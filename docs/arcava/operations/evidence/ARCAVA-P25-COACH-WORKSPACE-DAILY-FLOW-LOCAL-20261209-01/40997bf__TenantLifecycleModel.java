package com.projectb.api.arcava.domain;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.HexFormat;
import java.util.UUID;
import java.util.regex.Pattern;
import static com.projectb.api.arcava.domain.TenantModel.TenantId;
import static com.projectb.api.arcava.domain.TenantModel.TenantState;

/**
 * Local BusinessTenant lifecycle commands (ATC-04 SM-ARC-01 / R02-FR-ARC-001).
 * This is not TenantModel snapshot verification, PIAC activation or a production API.
 */
public final class TenantLifecycleModel {
  private TenantLifecycleModel() {}

  public enum Command { CREATE, ACTIVATE, SUSPEND, RESUME, CLOSE }
  public enum ErrorCode {
    DENIED, PRODUCTION_DENY, INVALID, DUPLICATE_SLUG, STALE_REVISION, INVALID_TRANSITION,
    REPLAY_CONFLICT, NOT_FOUND, CORRUPT, UNAVAILABLE
  }

  private static final Pattern SLUG = Pattern.compile("^[a-z0-9]+(?:-[a-z0-9]+)*$");

  public record ActorId(UUID value) {
    public ActorId { identity(value); }
  }

  public record CommandKey(String value) {
    public CommandKey { text(value, 128); }
  }

  public record Snapshot(TenantId tenantId, String slug, String displayName, TenantState state,
                         long revision, ActorId actor, String decisionRef, String policyRef,
                         Instant createdAt, Instant updatedAt) {
    public Snapshot {
      required(tenantId); requireSlug(slug); text(displayName, 200); required(state);
      if (revision < 1) throw invalid("revision must be positive");
      required(actor); text(decisionRef, 200); text(policyRef, 200);
      required(createdAt); required(updatedAt);
    }
    @Override public String toString() {
      return "TenantLifecycleSnapshot[state=" + state + ",revision=" + revision + "]";
    }
  }

  public record Receipt(TenantId tenantId, String slug, TenantState state, long revision,
                        ActorId actor, Command command, String decisionRef, String policyRef,
                        String commandDigest, CommandKey key, Instant at) {
    public Receipt {
      required(tenantId); requireSlug(slug); required(state);
      if (revision < 1) throw invalid("revision must be positive");
      required(actor); required(command); text(decisionRef, 200); text(policyRef, 200);
      text(commandDigest, 64); required(key); required(at);
      if (!commandDigest.matches("[0-9a-f]{64}")) throw invalid("canonical digest required");
    }
    @Override public String toString() {
      return "TenantLifecycleReceipt[command=" + command + ",state=" + state + ",revision=" + revision + "]";
    }
  }

  public static final class Denied extends RuntimeException {
    public final ErrorCode code;
    public Denied(ErrorCode code, String message) {
      super(safe(message));
      this.code = requiredCode(code);
    }
  }
  public static final class Conflict extends RuntimeException {
    public final ErrorCode code;
    public Conflict(ErrorCode code, String message) {
      super(safe(message));
      this.code = requiredCode(code);
    }
  }
  public static final class Fault extends RuntimeException {
    public final ErrorCode code;
    public Fault(ErrorCode code, String message) {
      super(safe(message));
      this.code = requiredCode(code);
    }
  }

  public static String requireSlug(String value) {
    text(value, 64);
    if (value.length() < 3 || !SLUG.matcher(value).matches()) throw invalid("canonical slug required");
    return value;
  }

  public static String requireDisplayName(String value) {
    text(value, 200);
    return value;
  }

  public static String commandDigest(Command command, ActorId actor, TenantId tenantOrNull,
                                     String slug, String displayName, long expectedRevision, CommandKey key) {
    required(command); required(actor); required(key);
    String canonical = field(command.name())
        + field(actor.value().toString())
        + field(tenantOrNull == null ? "" : tenantOrNull.value().toString())
        + field(slug == null ? "" : slug)
        + field(displayName == null ? "" : displayName)
        + field(Long.toString(expectedRevision))
        + field(key.value());
    try {
      byte[] hash = MessageDigest.getInstance("SHA-256").digest(canonical.getBytes(StandardCharsets.UTF_8));
      return HexFormat.of().formatHex(hash);
    } catch (Exception failure) {
      throw new IllegalStateException("digest unavailable");
    }
  }

  public static boolean sameReplayBinding(Receipt stored, Command command, ActorId actor,
                                          TenantId tenantOrNull, String slug, String digest) {
    if (stored == null || command == null || actor == null || digest == null || digest.isBlank()) return false;
    if (stored.command() != command) return false;
    if (!stored.actor().equals(actor)) return false;
    if (!stored.commandDigest().equals(digest)) return false;
    if (command == Command.CREATE) {
      return tenantOrNull == null && stored.slug().equals(slug);
    }
    return tenantOrNull != null && stored.tenantId().equals(tenantOrNull)
        && (slug == null || stored.slug().equals(slug));
  }

  public static TenantState requireTransition(TenantState current, Command command) {
    required(current); required(command);
    return switch (command) {
      case CREATE -> throw invalid("create is not a transition");
      case ACTIVATE -> current == TenantState.PROVISIONING ? TenantState.ACTIVE : bad(current, command);
      case SUSPEND -> current == TenantState.ACTIVE ? TenantState.SUSPENDED : bad(current, command);
      case RESUME -> current == TenantState.SUSPENDED ? TenantState.ACTIVE : bad(current, command);
      case CLOSE -> (current == TenantState.ACTIVE || current == TenantState.SUSPENDED)
          ? TenantState.CLOSED : bad(current, command);
    };
  }

  private static String field(String value) {
    byte[] bytes = value.getBytes(StandardCharsets.UTF_8);
    return bytes.length + ":" + value + ";";
  }
  private static TenantState bad(TenantState current, Command command) {
    throw new Conflict(ErrorCode.INVALID_TRANSITION, "invalid transition");
  }
  private static void required(Object value) {
    if (value == null) throw invalid("required lifecycle value missing");
  }
  private static void text(String value, int max) {
    if (value == null || value.isBlank() || value.length() > max) throw invalid("bounded nonblank text required");
  }
  private static void identity(UUID value) {
    if (value == null || value.equals(new UUID(0, 0))) throw invalid("non-nil identity required");
  }
  private static ErrorCode requiredCode(ErrorCode code) {
    if (code == null) throw invalid("error code required");
    return code;
  }
  private static String safe(String message) {
    if (message == null || message.isBlank()) return "lifecycle rejected";
    return message;
  }
  private static IllegalArgumentException invalid(String message) {
    return new IllegalArgumentException(message);
  }
}
