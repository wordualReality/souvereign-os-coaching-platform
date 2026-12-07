package com.projectb.api.arcava.security;

import com.projectb.api.arcava.domain.TenantLifecycleModel.Command;
import com.projectb.api.arcava.domain.TenantLifecycleModel.CommandKey;
import com.projectb.api.arcava.domain.TenantLifecycleModel.Conflict;
import com.projectb.api.arcava.domain.TenantLifecycleModel.Denied;
import com.projectb.api.arcava.domain.TenantLifecycleModel.ErrorCode;
import com.projectb.api.arcava.domain.TenantLifecycleModel.Fault;
import com.projectb.api.arcava.domain.TenantLifecycleModel.Receipt;
import com.projectb.api.arcava.domain.TenantModel;
import com.projectb.api.arcava.domain.TenantModel.BusinessTenant;
import com.projectb.api.arcava.domain.TenantModel.TenantId;
import com.projectb.api.arcava.domain.TenantModel.TenantState;
import com.projectb.api.arcava.domain.TenantModel.Verification;
import com.projectb.api.arcava.repositories.TenantLifecycleRepository;
import com.projectb.api.arcava.security.TenantLifecycleGuard.Evidence;
import com.projectb.api.arcava.security.TenantLifecycleGuard.Purpose;
import com.projectb.api.arcava.security.TenantLifecycleGuard.Request;
import com.projectb.api.arcava.security.TenantLifecycleGuard.State;
import com.projectb.api.arcava.services.TenantLifecycleService;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import static org.junit.jupiter.api.Assertions.*;

/** SYNTHETIC_TEST_ONLY local lifecycle. Not admitted T020/A09 or production HTTP. */
class TenantLifecycleIntegrationTest {
  static final Instant NOW = Instant.parse("2026-12-07T12:00:00Z");
  static final Clock CLOCK = Clock.fixed(NOW, ZoneOffset.UTC);
  static final UUID ACTOR = new UUID(0, 21), OTHER = new UUID(0, 99);
  @TempDir Path temp;
  Path journal;
  TenantLifecycleRepository repository;
  TenantLifecycleService service;

  @BeforeEach void openDisposableJournal() throws Exception {
    journal = temp.resolve("lifecycle.jsonl");
    repository = TenantLifecycleRepository.open(journal);
    service = service(repository, evidence -> current(evidence.operation(), evidence.tenant(), evidence.slug(),
        evidence.expectedRevision()));
  }

  /** SYNTHETIC_TEST_ONLY. No production trust factory, bean, header or verifier. */
  static Evidence current(Command command, UUID tenant, String slug, long revision) {
    return new Evidence(ACTOR, command, Purpose.PLATFORM_TENANT_LIFECYCLE, tenant, slug, revision,
        "synthetic-tenant-lifecycle-policy", "synthetic-decision-" + command, State.CURRENT,
        NOW.minusSeconds(60), NOW.plusSeconds(60), null);
  }
  static Request createReq(String slug) {
    return new Request(ACTOR, Command.CREATE, Purpose.PLATFORM_TENANT_LIFECYCLE, null, slug, 0);
  }
  static Request op(Command command, UUID tenant, String slug, long revision) {
    return new Request(ACTOR, command, Purpose.PLATFORM_TENANT_LIFECYCLE, tenant, slug, revision);
  }
  static TenantLifecycleService service(TenantLifecycleRepository repo,
                                        TenantLifecycleGuard.ContextSource source) {
    return new TenantLifecycleService(new TenantLifecycleGuard(CLOCK, source), repo, CLOCK);
  }
  static CommandKey key(String value) { return new CommandKey(value); }

  Receipt provision(String slug, String key) {
    return service.create(createReq(slug), key(key), "Synthetic studio");
  }

  @Test void a1CreateIssuesTypedIdUniqueSlugAndProvisioningOnly() {
    Receipt first = provision("studio-alpha", "create-alpha");
    assertEquals(TenantState.PROVISIONING, first.state());
    assertEquals(1, first.revision());
    assertEquals("studio-alpha", first.slug());
    assertInstanceOf(TenantId.class, first.tenantId());
    assertNotEquals(new UUID(0, 0), first.tenantId().value());
    Conflict duplicate = assertThrows(Conflict.class, () -> provision("studio-alpha", "create-alpha-2"));
    assertEquals(ErrorCode.DUPLICATE_SLUG, duplicate.code);
    assertThrows(IllegalArgumentException.class, () -> provision("AB", "bad-slug"));
    Denied production = assertThrows(Denied.class, () -> new TenantLifecycleService(
        new TenantLifecycleGuard(CLOCK), repository, CLOCK).create(createReq("studio-prod"), key("prod"), "x"));
    assertEquals(ErrorCode.PRODUCTION_DENY, production.code);
    assertEquals(0, new TenantLifecycleService(new TenantLifecycleGuard(CLOCK), repository, CLOCK).observations());
  }

  @Test void a2ValidAndInvalidTransitionsIncludingTerminalClose() throws Exception {
    Receipt created = provision("studio-flow", "create-flow");
    UUID id = created.tenantId().value();
    Receipt active = service.activate(op(Command.ACTIVATE, id, "studio-flow", 1), key("activate-flow"));
    assertEquals(TenantState.ACTIVE, active.state());
    assertEquals(2, active.revision());
    Receipt suspended = service.suspend(op(Command.SUSPEND, id, "studio-flow", 2), key("suspend-flow"));
    assertEquals(TenantState.SUSPENDED, suspended.state());
    Receipt resumed = service.resume(op(Command.RESUME, id, "studio-flow", 3), key("resume-flow"));
    assertEquals(TenantState.ACTIVE, resumed.state());
    Receipt closed = service.close(op(Command.CLOSE, id, "studio-flow", 4), key("close-flow"));
    assertEquals(TenantState.CLOSED, closed.state());
    assertEquals(ErrorCode.INVALID_TRANSITION, assertThrows(Conflict.class,
        () -> service.resume(op(Command.RESUME, id, "studio-flow", 5), key("resume-closed"))).code);
    Receipt other = provision("studio-prov", "create-prov");
    assertEquals(ErrorCode.INVALID_TRANSITION, assertThrows(Conflict.class,
        () -> service.suspend(op(Command.SUSPEND, other.tenantId().value(), "studio-prov", 1), key("bad-suspend"))).code);
    assertEquals(ErrorCode.INVALID_TRANSITION, assertThrows(Conflict.class,
        () -> service.close(op(Command.CLOSE, other.tenantId().value(), "studio-prov", 1), key("bad-close"))).code);
    TenantLifecycleRepository reopened = TenantLifecycleRepository.open(journal);
    assertEquals(TenantState.CLOSED, reopened.require(created.tenantId()).state());
  }

  @Test void a3MissingStaleRevokedForeignWrongOperationAndProductionDenyBeforeLookup() {
    service = service(repository, request -> null);
    assertEquals(ErrorCode.DENIED, assertThrows(Denied.class,
        () -> service.create(createReq("studio-none"), key("missing-2"), "x")).code);
    service = service(repository, request -> current(Command.ACTIVATE, null, request.slug(), 0));
    assertEquals(ErrorCode.DENIED, assertThrows(Denied.class,
        () -> service.create(createReq("studio-wrong-op"), key("wrong-op"), "x")).code);
    Receipt created = provisionWith(repository, "studio-auth", "create-auth");
    service = service(repository, request -> current(request.operation(), OTHER, request.slug(), request.expectedRevision()));
    assertEquals(ErrorCode.DENIED, assertThrows(Denied.class,
        () -> service.activate(op(Command.ACTIVATE, created.tenantId().value(), "studio-auth", 1), key("foreign"))).code);
    service = service(repository, request -> {
      Evidence base = current(request.operation(), request.tenant(), request.slug(), request.expectedRevision());
      return new Evidence(base.actor(), base.operation(), base.purpose(), base.tenant(), base.slug(), base.revision(),
          base.policyRef(), base.decisionRef(), State.STALE, base.effectiveAt(), base.expiresAt(), null);
    });
    assertEquals(ErrorCode.DENIED, assertThrows(Denied.class,
        () -> service.activate(op(Command.ACTIVATE, created.tenantId().value(), "studio-auth", 1), key("stale-ev"))).code);
    service = service(repository, request -> {
      Evidence base = current(request.operation(), request.tenant(), request.slug(), request.expectedRevision());
      return new Evidence(base.actor(), base.operation(), base.purpose(), base.tenant(), base.slug(), base.revision(),
          base.policyRef(), base.decisionRef(), State.CURRENT, base.effectiveAt(), base.expiresAt(), NOW);
    });
    assertEquals(ErrorCode.DENIED, assertThrows(Denied.class,
        () -> service.activate(op(Command.ACTIVATE, created.tenantId().value(), "studio-auth", 1), key("revoked"))).code);
    assertEquals(ErrorCode.DENIED, assertThrows(Denied.class,
        () -> service.activate(new Request(ACTOR, Command.ACTIVATE, null, created.tenantId().value(),
            "studio-auth", 1), key("purpose"))).code);
    TenantLifecycleService production = new TenantLifecycleService(new TenantLifecycleGuard(CLOCK), repository, CLOCK);
    int observed = production.observations();
    assertEquals(ErrorCode.PRODUCTION_DENY, assertThrows(Denied.class,
        () -> production.activate(op(Command.ACTIVATE, created.tenantId().value(), "studio-auth", 1), key("prod"))).code);
    assertEquals(observed, production.observations());
  }

  Receipt provisionWith(TenantLifecycleRepository repo, String slug, String key) {
    TenantLifecycleService local = service(repo, request -> current(request.operation(), request.tenant(),
        request.slug(), request.expectedRevision()));
    return local.create(createReq(slug), key(key), "Synthetic studio");
  }

  @Test void a4CasConcurrentDuplicateExactReplayAndDivergentConflict() throws Exception {
    Receipt created = provision("studio-cas", "create-cas");
    UUID id = created.tenantId().value();
    service.activate(op(Command.ACTIVATE, id, "studio-cas", 1), key("activate-cas"));
    assertEquals(ErrorCode.STALE_REVISION, assertThrows(Conflict.class,
        () -> service.suspend(op(Command.SUSPEND, id, "studio-cas", 1), key("stale-rev"))).code);
    Receipt replay = service.activate(op(Command.ACTIVATE, id, "studio-cas", 1), key("activate-cas"));
    assertEquals(created.tenantId(), replay.tenantId());
    assertEquals(2, replay.revision());
    assertEquals(TenantState.ACTIVE, replay.state());
    assertEquals(ErrorCode.REPLAY_CONFLICT, assertThrows(Conflict.class,
        () -> service.suspend(op(Command.SUSPEND, id, "studio-cas", 2), key("activate-cas"))).code);
    ExecutorService pool = Executors.newFixedThreadPool(2);
    CyclicBarrier barrier = new CyclicBarrier(2);
    List<Future<Object>> results = new ArrayList<>();
    for (int i = 0; i < 2; i++) {
      String key = "dup-" + i;
      results.add(pool.submit(() -> {
        barrier.await(2, TimeUnit.SECONDS);
        try { return provision("studio-race", key); }
        catch (RuntimeException error) { return error; }
      }));
    }
    Object a = results.get(0).get(3, TimeUnit.SECONDS);
    Object b = results.get(1).get(3, TimeUnit.SECONDS);
    pool.shutdownNow();
    boolean oneReceipt = (a instanceof Receipt) ^ (b instanceof Receipt);
    boolean oneDuplicate = (a instanceof Conflict first && first.code == ErrorCode.DUPLICATE_SLUG)
        || (b instanceof Conflict second && second.code == ErrorCode.DUPLICATE_SLUG);
    assertTrue(oneReceipt && oneDuplicate);
    TenantLifecycleRepository reopened = TenantLifecycleRepository.open(journal);
    TenantLifecycleService again = service(reopened, request -> current(request.operation(), request.tenant(),
        request.slug(), request.expectedRevision()));
    Receipt afterOpen = again.activate(op(Command.ACTIVATE, id, "studio-cas", 1), key("activate-cas"));
    assertEquals(replay.commandDigest(), afterOpen.commandDigest());
    assertEquals(replay.tenantId(), afterOpen.tenantId());
  }

  @Test void a5DurableReopenAtomicityFaultInjectionAndCorruptionFailClosed() throws Exception {
    Receipt created = provision("studio-dur", "create-dur");
    service.activate(op(Command.ACTIVATE, created.tenantId().value(), "studio-dur", 1), key("activate-dur"));
    TenantLifecycleRepository reopened = TenantLifecycleRepository.open(journal);
    assertEquals(TenantState.ACTIVE, reopened.require(created.tenantId()).state());
    assertEquals(created.actor(), reopened.require(created.tenantId()).actor());
    Path other = temp.resolve("other.jsonl");
    TenantLifecycleRepository foreign = TenantLifecycleRepository.open(other);
    provisionWith(foreign, "studio-foreign", "create-foreign");
    assertEquals(ErrorCode.NOT_FOUND, assertThrows(Fault.class, () ->
        reopened.require(new TenantId(OTHER))).code);
    TenantLifecycleRepository failing = TenantLifecycleRepository.open(temp.resolve("fail.jsonl"),
        (path, line) -> { throw new java.io.IOException("injected"); });
    TenantLifecycleService failingService = service(failing, request -> current(request.operation(),
        request.tenant(), request.slug(), request.expectedRevision()));
    assertEquals(ErrorCode.UNAVAILABLE, assertThrows(Fault.class,
        () -> failingService.create(createReq("studio-fail"), key("fail"), "x")).code);
    Files.writeString(journal, "{not-json}\n", StandardOpenOption.APPEND);
    assertEquals(ErrorCode.CORRUPT, assertThrows(Fault.class, () -> TenantLifecycleRepository.open(journal)).code);
    TenantLifecycleRepository still = TenantLifecycleRepository.open(other);
    assertEquals("studio-foreign", still.require(still.existing(key("create-foreign")).tenantId()).slug());
  }

  @Test void a6TypedModelAndOwnerGuardRemainClosedAndUnverified() {
    for (TenantState state : TenantState.values()) {
      var snapshot = new BusinessTenant(new TenantId(new UUID(0, 2)), "synthetic", Optional.of(state),
          Optional.empty(), Optional.empty());
      assertEquals(Verification.NOT_VERIFIED, snapshot.verification());
      var guard = new OwnerGuard(CLOCK);
      var request = new TrustedRequestContext.Request(new UUID(0, 4), new UUID(0, 2), new UUID(0, 3),
          new UUID(0, 99), TrustedRequestContext.Purpose.COACHING_SUPPORT,
          TrustedRequestContext.Operation.SENSITIVE_CLIENT_READ, 1);
      var decision = guard.authorize(request);
      assertFalse(decision.allowed());
      assertEquals(OwnerGuard.Reason.PIAC_NOT_CONNECTED, decision.reason());
    }
    assertEquals(4, TenantModel.TenantState.values().length);
  }
}
