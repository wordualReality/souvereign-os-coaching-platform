package com.projectb.api.arcava.security;

import com.projectb.api.arcava.domain.TenantLifecycleModel;
import com.projectb.api.arcava.domain.TenantLifecycleModel.Command;
import java.time.Clock;
import java.time.Instant;
import java.util.Objects;
import java.util.UUID;

/**
 * Operation-specific local lifecycle authority. Independent from OwnerGuard
 * SENSITIVE_CLIENT_READ. Production construction denies before any storage lookup.
 */
public final class TenantLifecycleGuard {
  public enum Reason {
    ALLOW_SYNTHETIC_LIFECYCLE, REQUEST_INVALID, PRODUCTION_DENY, TRUST_UNAVAILABLE,
    CONTEXT_MISMATCH, EVIDENCE_MISSING, EVIDENCE_BINDING_MISMATCH, EVIDENCE_NOT_CURRENT,
    EVIDENCE_TIME_INVALID
  }
  public enum Purpose { PLATFORM_TENANT_LIFECYCLE }
  public enum State { CURRENT, UNKNOWN, DENIED, REVOKED, STALE }
  public record Request(UUID claimedActor, Command operation, Purpose purpose, UUID tenant,
                        String slug, long expectedRevision) {}
  public record Evidence(UUID actor, Command operation, Purpose purpose, UUID tenant, String slug,
                         long revision, String policyRef, String decisionRef, State state,
                         Instant effectiveAt, Instant expiresAt, Instant revokedAt) {}
  public record Decision(boolean allowed, Reason reason, String policyRef, String decisionRef) {}

  @FunctionalInterface interface ContextSource { Evidence resolve(Request request); }

  private final Clock clock;
  private final ContextSource source;

  /** Production path: no admitted issuer. Always DENY, never consult storage. */
  public TenantLifecycleGuard(Clock clock) { this(clock, null); }

  /** SYNTHETIC_TEST_ONLY fixture seam. Not a production registration API. */
  TenantLifecycleGuard(Clock clock, ContextSource source) {
    this.clock = Objects.requireNonNull(clock);
    this.source = source;
  }

  public Decision authorize(Request request) {
    if (!wellFormed(request)) return deny(Reason.REQUEST_INVALID);
    if (source == null) return deny(Reason.PRODUCTION_DENY);
    Evidence evidence;
    try { evidence = source.resolve(request); }
    catch (RuntimeException failure) { return deny(Reason.TRUST_UNAVAILABLE); }
    if (evidence == null) return deny(Reason.EVIDENCE_MISSING);
    if (!Objects.equals(request.claimedActor(), evidence.actor())
        || request.operation() != evidence.operation()
        || request.purpose() != evidence.purpose()
        || !Objects.equals(request.tenant(), evidence.tenant())
        || !Objects.equals(normalize(request.slug()), normalize(evidence.slug()))
        || request.expectedRevision() != evidence.revision())
      return deny(Reason.CONTEXT_MISMATCH);
    if (blank(evidence.policyRef()) || blank(evidence.decisionRef()))
      return deny(Reason.EVIDENCE_BINDING_MISMATCH);
    if (evidence.state() != State.CURRENT) return deny(Reason.EVIDENCE_NOT_CURRENT);
    Instant now = clock.instant();
    if (evidence.effectiveAt() == null || evidence.expiresAt() == null || now.isBefore(evidence.effectiveAt())
        || !now.isBefore(evidence.expiresAt())
        || (evidence.revokedAt() != null && !now.isBefore(evidence.revokedAt())))
      return deny(Reason.EVIDENCE_TIME_INVALID);
    return new Decision(true, Reason.ALLOW_SYNTHETIC_LIFECYCLE, evidence.policyRef(), evidence.decisionRef());
  }

  private static boolean wellFormed(Request request) {
    if (request == null || request.claimedActor() == null || request.claimedActor().equals(new UUID(0, 0))
        || request.operation() == null || request.purpose() != Purpose.PLATFORM_TENANT_LIFECYCLE)
      return false;
    if (request.operation() == Command.CREATE) {
      if (request.tenant() != null || request.expectedRevision() != 0) return false;
      try {
        TenantLifecycleModel.requireSlug(request.slug());
        return true;
      } catch (RuntimeException invalid) { return false; }
    }
    if (request.tenant() == null || request.tenant().equals(new UUID(0, 0)) || request.expectedRevision() < 1)
      return false;
    if (request.slug() != null) {
      try { TenantLifecycleModel.requireSlug(request.slug()); }
      catch (RuntimeException invalid) { return false; }
    }
    return true;
  }

  private static Decision deny(Reason reason) {
    return new Decision(false, reason, null, null);
  }
  private static boolean blank(String value) { return value == null || value.isBlank(); }
  private static String normalize(String slug) { return slug == null ? null : slug; }
}
