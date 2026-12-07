package com.projectb.api.arcava.services;

import com.projectb.api.arcava.domain.TenantLifecycleModel;
import com.projectb.api.arcava.domain.TenantLifecycleModel.ActorId;
import com.projectb.api.arcava.domain.TenantLifecycleModel.Command;
import com.projectb.api.arcava.domain.TenantLifecycleModel.CommandKey;
import com.projectb.api.arcava.domain.TenantLifecycleModel.Conflict;
import com.projectb.api.arcava.domain.TenantLifecycleModel.Denied;
import com.projectb.api.arcava.domain.TenantLifecycleModel.ErrorCode;
import com.projectb.api.arcava.domain.TenantLifecycleModel.Receipt;
import com.projectb.api.arcava.domain.TenantLifecycleModel.Snapshot;
import com.projectb.api.arcava.domain.TenantModel.TenantId;
import com.projectb.api.arcava.domain.TenantModel.TenantState;
import com.projectb.api.arcava.repositories.TenantLifecycleRepository;
import com.projectb.api.arcava.security.TenantLifecycleGuard;
import com.projectb.api.arcava.security.TenantLifecycleGuard.Decision;
import com.projectb.api.arcava.security.TenantLifecycleGuard.Request;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Clock;
import java.time.Instant;
import java.util.HexFormat;
import java.util.Objects;
import java.util.UUID;

/** Guarded local lifecycle commands. No HTTP, bean or registered production operation. */
public final class TenantLifecycleService {
  private final TenantLifecycleGuard guard;
  private final TenantLifecycleRepository repository;
  private final Clock clock;

  public TenantLifecycleService(TenantLifecycleGuard guard, TenantLifecycleRepository repository, Clock clock) {
    this.guard = Objects.requireNonNull(guard);
    this.repository = Objects.requireNonNull(repository);
    this.clock = Objects.requireNonNull(clock);
  }

  public int observations() { return repository.observations(); }

  public Receipt create(Request request, CommandKey key, String displayName) {
    requireCommand(request, Command.CREATE);
    String slug = TenantLifecycleModel.requireSlug(request.slug());
    String name = displayName == null ? "" : displayName.trim();
    if (name.isBlank() || name.length() > 200) throw invalid();
    Decision decision = authorize(request);
    String digest = digest(Command.CREATE, slug, name, null, 0, key);
    Instant at = clock.instant();
    synchronized (repository) {
      Receipt existing = repository.existing(key);
      if (existing != null) {
        if (!existing.commandDigest().equals(digest) || existing.command() != Command.CREATE)
          throw new Conflict(ErrorCode.REPLAY_CONFLICT, "divergent replay");
        return existing;
      }
      TenantId tenantId = new TenantId(UUID.randomUUID());
      return repository.commit(key, digest, tenantId, slug, name, Command.CREATE, TenantState.PROVISIONING, 1,
          new ActorId(request.claimedActor()), decision.decisionRef(), decision.policyRef(), at);
    }
  }

  public Receipt activate(Request request, CommandKey key) { return transition(request, key, Command.ACTIVATE); }
  public Receipt suspend(Request request, CommandKey key) { return transition(request, key, Command.SUSPEND); }
  public Receipt resume(Request request, CommandKey key) { return transition(request, key, Command.RESUME); }
  public Receipt close(Request request, CommandKey key) { return transition(request, key, Command.CLOSE); }

  private Receipt transition(Request request, CommandKey key, Command command) {
    requireCommand(request, command);
    Decision decision = authorize(request);
    TenantId tenantId = new TenantId(request.tenant());
    synchronized (repository) {
      Receipt existing = repository.existing(key);
      if (existing != null) {
        if (existing.command() != command) throw new Conflict(ErrorCode.REPLAY_CONFLICT, "divergent replay");
        return existing;
      }
      Snapshot current = repository.require(tenantId);
      if (request.expectedRevision() != current.revision())
        throw new Conflict(ErrorCode.STALE_REVISION, "stale revision");
      if (request.slug() != null && !current.slug().equals(request.slug()))
        throw new TenantLifecycleModel.Fault(ErrorCode.NOT_FOUND, "tenant not found");
      TenantState next = TenantLifecycleModel.requireTransition(current.state(), command);
      String digest = digest(command, current.slug(), current.displayName(), tenantId, request.expectedRevision(), key);
      return repository.commit(key, digest, tenantId, current.slug(), current.displayName(), command, next,
          current.revision() + 1, new ActorId(request.claimedActor()), decision.decisionRef(),
          decision.policyRef(), clock.instant());
    }
  }

  private Decision authorize(Request request) {
    Decision decision = guard.authorize(request);
    if (!decision.allowed()) {
      ErrorCode code = decision.reason() == TenantLifecycleGuard.Reason.PRODUCTION_DENY
          ? ErrorCode.PRODUCTION_DENY : ErrorCode.DENIED;
      throw new Denied(code, "lifecycle authority denied");
    }
    return decision;
  }

  private static void requireCommand(Request request, Command command) {
    if (request == null || request.operation() != command) throw invalid();
    Objects.requireNonNull(command);
  }

  private static IllegalArgumentException invalid() {
    return new IllegalArgumentException("invalid lifecycle command");
  }

  static String digest(Command command, String slug, String displayName, TenantId tenantId,
                       long expectedRevision, CommandKey key) {
    String canonical = command.name() + "|" + slug + "|" + displayName + "|"
        + (tenantId == null ? "" : tenantId.value()) + "|" + expectedRevision + "|" + key.value();
    try {
      byte[] hash = MessageDigest.getInstance("SHA-256").digest(canonical.getBytes(StandardCharsets.UTF_8));
      return HexFormat.of().formatHex(hash);
    } catch (Exception failure) {
      throw new IllegalStateException("digest unavailable");
    }
  }
}
