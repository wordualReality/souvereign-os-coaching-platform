package com.projectb.api.arcava.security;

import com.projectb.api.arcava.domain.TenantLifecycleModel;
import com.projectb.api.arcava.domain.TenantLifecycleModel.ActorId;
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
import com.projectb.api.json.JsonMini;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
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
    return currentFor(ACTOR, command, tenant, slug, revision);
  }
  static Evidence currentFor(UUID actor, Command command, UUID tenant, String slug, long revision) {
    return new Evidence(actor, command, Purpose.PLATFORM_TENANT_LIFECYCLE, tenant, slug, revision,
        "synthetic-tenant-lifecycle-policy", "synthetic-decision-" + command, State.CURRENT,
        NOW.minusSeconds(60), NOW.plusSeconds(60), null);
  }
  static TenantLifecycleGuard.ContextSource scopedProof() {
    return request -> currentFor(request.claimedActor(), request.operation(), request.tenant(),
        request.slug(), request.expectedRevision());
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

  @Test void d1ReplayBindingRejectsForeignTenantSameKeyWithoutDisclosure() throws Exception {
    TenantLifecycleService scoped = service(repository, scopedProof());
    Receipt alpha = scoped.create(createReq("studio-alpha-r1"), key("create-alpha-r1"), "Alpha studio");
    Receipt alphaActivate = scoped.activate(op(Command.ACTIVATE, alpha.tenantId().value(), "studio-alpha-r1", 1),
        key("shared-activate"));
    Receipt bravo = scoped.create(new Request(OTHER, Command.CREATE, Purpose.PLATFORM_TENANT_LIFECYCLE, null,
        "studio-bravo-r1", 0), key("create-bravo-r1"), "Bravo studio");
    Conflict foreign = assertThrows(Conflict.class, () -> scoped.activate(
        new Request(OTHER, Command.ACTIVATE, Purpose.PLATFORM_TENANT_LIFECYCLE, bravo.tenantId().value(),
            "studio-bravo-r1", 1), key("shared-activate")));
    assertEquals(ErrorCode.REPLAY_CONFLICT, foreign.code);
    assertFalse(foreign.getMessage().contains("studio-alpha-r1"));
    assertFalse(foreign.getMessage().contains(alpha.tenantId().value().toString()));
    assertFalse(foreign.toString().contains("studio-alpha-r1"));
    assertEquals(ErrorCode.REPLAY_CONFLICT, assertThrows(Conflict.class, () -> scoped.activate(
        op(Command.ACTIVATE, alpha.tenantId().value(), "studio-alpha-r1", 2), key("shared-activate"))).code);
    assertEquals(ErrorCode.REPLAY_CONFLICT, assertThrows(Conflict.class, () -> scoped.activate(
        op(Command.ACTIVATE, alpha.tenantId().value(), "studio-bravo-r1", 1), key("shared-activate"))).code);
    assertEquals(ErrorCode.REPLAY_CONFLICT, assertThrows(Conflict.class, () -> scoped.activate(
        new Request(OTHER, Command.ACTIVATE, Purpose.PLATFORM_TENANT_LIFECYCLE, alpha.tenantId().value(),
            "studio-alpha-r1", 1), key("shared-activate"))).code);
    assertEquals(ErrorCode.REPLAY_CONFLICT, assertThrows(Conflict.class, () -> scoped.create(
        createReq("studio-alpha-r1"), key("create-alpha-r1"), "Renamed studio")).code);
    Receipt exact = scoped.activate(op(Command.ACTIVATE, alpha.tenantId().value(), "studio-alpha-r1", 1),
        key("shared-activate"));
    assertEquals(alphaActivate.commandDigest(), exact.commandDigest());
    assertEquals(alphaActivate.tenantId(), exact.tenantId());
    assertEquals(alphaActivate.actor(), exact.actor());
    assertEquals(alphaActivate.revision(), exact.revision());
    TenantLifecycleRepository reopened = TenantLifecycleRepository.open(journal);
    TenantLifecycleService again = service(reopened, scopedProof());
    Receipt afterOpen = again.activate(op(Command.ACTIVATE, alpha.tenantId().value(), "studio-alpha-r1", 1),
        key("shared-activate"));
    assertEquals(alphaActivate.commandDigest(), afterOpen.commandDigest());
    assertEquals(alphaActivate.tenantId(), afterOpen.tenantId());
    Conflict foreignAfterOpen = assertThrows(Conflict.class, () -> again.activate(
        new Request(OTHER, Command.ACTIVATE, Purpose.PLATFORM_TENANT_LIFECYCLE, bravo.tenantId().value(),
            "studio-bravo-r1", 1), key("shared-activate")));
    assertEquals(ErrorCode.REPLAY_CONFLICT, foreignAfterOpen.code);
    assertFalse(foreignAfterOpen.getMessage().contains("studio-alpha-r1"));
  }

  @Test void d2WellFormedInvalidJournalRowsFailClosedAndIncompleteTailIsDiscarded() throws Exception {
    Path invalidCreate = temp.resolve("activate-first.jsonl");
    Files.writeString(invalidCreate, signedRow("activate-first", new UUID(0, 31), "studio-activate-first",
        "Ghost", Command.ACTIVATE, TenantState.ACTIVE, 1L, ACTOR) + "\n");
    assertEquals(ErrorCode.CORRUPT, assertThrows(Fault.class, () ->
        TenantLifecycleRepository.open(invalidCreate)).code);

    Receipt created = provision("studio-integrity", "create-integrity");
    Files.writeString(journal, signedRow("illegal-close", created.tenantId().value(), "studio-integrity",
        "Synthetic studio", Command.CLOSE, TenantState.CLOSED, 2L, ACTOR) + "\n",
        StandardOpenOption.APPEND);
    assertEquals(ErrorCode.CORRUPT, assertThrows(Fault.class, () ->
        TenantLifecycleRepository.open(journal)).code);

    Path jump = temp.resolve("revision-jump.jsonl");
    Receipt intact = provisionWith(TenantLifecycleRepository.open(jump), "studio-jump", "create-jump");
    Files.writeString(jump, signedRow("jump-activate", intact.tenantId().value(), "studio-jump",
        "Synthetic studio", Command.ACTIVATE, TenantState.ACTIVE, 5L, ACTOR) + "\n",
        StandardOpenOption.APPEND);
    assertEquals(ErrorCode.CORRUPT, assertThrows(Fault.class, () -> TenantLifecycleRepository.open(jump)).code);

    Path dup = temp.resolve("dup-slug.jsonl");
    provisionWith(TenantLifecycleRepository.open(dup), "studio-dup", "create-dup-1");
    Files.writeString(dup, signedRow("create-dup-2", new UUID(0, 41), "studio-dup", "Other name",
        Command.CREATE, TenantState.PROVISIONING, 1L, ACTOR) + "\n",
        StandardOpenOption.APPEND);
    assertEquals(ErrorCode.CORRUPT, assertThrows(Fault.class, () -> TenantLifecycleRepository.open(dup)).code);

    Path renamed = temp.resolve("renamed.jsonl");
    Receipt named = provisionWith(TenantLifecycleRepository.open(renamed), "studio-named", "create-named");
    Files.writeString(renamed, signedRow("activate-renamed", named.tenantId().value(), "studio-named",
        "Changed name", Command.ACTIVATE, TenantState.ACTIVE, 2L, ACTOR) + "\n",
        StandardOpenOption.APPEND);
    assertEquals(ErrorCode.CORRUPT, assertThrows(Fault.class, () -> TenantLifecycleRepository.open(renamed)).code);

    Path closed = temp.resolve("closed-then-resume.jsonl");
    TenantLifecycleRepository closing = TenantLifecycleRepository.open(closed);
    TenantLifecycleService closingService = service(closing, scopedProof());
    Receipt flow = closingService.create(createReq("studio-closed"), key("create-closed"), "Synthetic studio");
    closingService.activate(op(Command.ACTIVATE, flow.tenantId().value(), "studio-closed", 1), key("activate-closed"));
    closingService.close(op(Command.CLOSE, flow.tenantId().value(), "studio-closed", 2), key("close-closed"));
    Files.writeString(closed, signedRow("resume-closed", flow.tenantId().value(), "studio-closed",
        "Synthetic studio", Command.RESUME, TenantState.ACTIVE, 4L, ACTOR) + "\n",
        StandardOpenOption.APPEND);
    assertEquals(ErrorCode.CORRUPT, assertThrows(Fault.class, () -> TenantLifecycleRepository.open(closed)).code);

    Path badDigest = temp.resolve("bad-digest.jsonl");
    Receipt hashed = provisionWith(TenantLifecycleRepository.open(badDigest), "studio-digest", "create-digest");
    Files.writeString(badDigest, journalRow("activate-digest", "0".repeat(64), hashed.tenantId().value(),
        "studio-digest", "Synthetic studio", "ACTIVATE", "ACTIVE", 2L, ACTOR) + "\n",
        StandardOpenOption.APPEND);
    assertEquals(ErrorCode.CORRUPT, assertThrows(Fault.class, () -> TenantLifecycleRepository.open(badDigest)).code);

    Path other = temp.resolve("other-integrity.jsonl");
    TenantLifecycleRepository foreign = TenantLifecycleRepository.open(other);
    provisionWith(foreign, "studio-other-integrity", "create-other-integrity");
    assertEquals("studio-other-integrity",
        foreign.require(foreign.existing(key("create-other-integrity")).tenantId()).slug());

    Path tail = temp.resolve("incomplete-tail.jsonl");
    Receipt kept = provisionWith(TenantLifecycleRepository.open(tail), "studio-tail", "create-tail");
    Files.writeString(tail, "{\"partial\":true", StandardOpenOption.APPEND);
    TenantLifecycleRepository reopened = TenantLifecycleRepository.open(tail);
    assertEquals(TenantState.PROVISIONING, reopened.require(kept.tenantId()).state());
    assertEquals(kept.slug(), reopened.require(kept.tenantId()).slug());
  }

  @Test void d2DirectCommitRejectsIllegalCreateBeforeAppend() throws Exception {
    Path path = temp.resolve("direct-create.jsonl");
    TenantLifecycleRepository repo = TenantLifecycleRepository.open(path);
    Receipt kept = provisionWith(repo, "studio-kept", "create-kept");
    byte[] before = Files.readAllBytes(path);
    ActorId actor = new ActorId(ACTOR);
    CommandKey activeKey = key("illegal-create-active");
    TenantId ghost = new TenantId(new UUID(0, 51));
    String digest = TenantLifecycleModel.commandDigest(Command.CREATE, actor, null, "studio-illegal-active",
        "Ghost studio", 0, activeKey);
    assertEquals(ErrorCode.CORRUPT, assertThrows(Fault.class, () -> repo.commit(activeKey, digest, ghost,
        "studio-illegal-active", "Ghost studio", Command.CREATE, TenantState.ACTIVE, 1L, actor,
        "synthetic-decision-CREATE", "synthetic-tenant-lifecycle-policy", NOW)).code);
    CommandKey revisionKey = key("illegal-create-revision");
    String revisionDigest = TenantLifecycleModel.commandDigest(Command.CREATE, actor, null, "studio-illegal-rev",
        "Ghost studio", 0, revisionKey);
    assertEquals(ErrorCode.CORRUPT, assertThrows(Fault.class, () -> repo.commit(revisionKey, revisionDigest,
        new TenantId(new UUID(0, 52)), "studio-illegal-rev", "Ghost studio", Command.CREATE,
        TenantState.PROVISIONING, 2L, actor, "synthetic-decision-CREATE",
        "synthetic-tenant-lifecycle-policy", NOW)).code);
    CommandKey nameKey = key("illegal-create-name");
    String nameDigest = TenantLifecycleModel.commandDigest(Command.CREATE, actor, null, "studio-illegal-name",
        "  ", 0, nameKey);
    assertThrows(IllegalArgumentException.class, () -> repo.commit(nameKey, nameDigest,
        new TenantId(new UUID(0, 53)), "studio-illegal-name", "  ", Command.CREATE,
        TenantState.PROVISIONING, 1L, actor, "synthetic-decision-CREATE",
        "synthetic-tenant-lifecycle-policy", NOW));
    assertArrayEquals(before, Files.readAllBytes(path));
    assertEquals(kept.slug(), repo.require(kept.tenantId()).slug());
    assertNull(repo.existing(activeKey));
    assertNull(repo.existing(revisionKey));
    assertNull(repo.existing(nameKey));
    TenantLifecycleRepository reopened = TenantLifecycleRepository.open(path);
    assertEquals(kept.tenantId(), reopened.require(kept.tenantId()).tenantId());
    assertEquals(TenantState.PROVISIONING, reopened.require(kept.tenantId()).state());
    assertNull(reopened.existing(activeKey));
  }

  @Test void d2CompetingSameRevisionTransitionsOneWins() throws Exception {
    Receipt created = provision("studio-compete", "create-compete");
    UUID id = created.tenantId().value();
    service.activate(op(Command.ACTIVATE, id, "studio-compete", 1), key("activate-compete"));
    ExecutorService pool = Executors.newFixedThreadPool(2);
    CyclicBarrier barrier = new CyclicBarrier(2);
    List<Future<Object>> results = new ArrayList<>();
    results.add(pool.submit(() -> {
      barrier.await(2, TimeUnit.SECONDS);
      try { return service.suspend(op(Command.SUSPEND, id, "studio-compete", 2), key("suspend-compete")); }
      catch (RuntimeException error) { return error; }
    }));
    results.add(pool.submit(() -> {
      barrier.await(2, TimeUnit.SECONDS);
      try { return service.close(op(Command.CLOSE, id, "studio-compete", 2), key("close-compete")); }
      catch (RuntimeException error) { return error; }
    }));
    Object a = results.get(0).get(3, TimeUnit.SECONDS);
    Object b = results.get(1).get(3, TimeUnit.SECONDS);
    pool.shutdownNow();
    boolean oneReceipt = (a instanceof Receipt) ^ (b instanceof Receipt);
    boolean oneStale = (a instanceof Conflict first && first.code == ErrorCode.STALE_REVISION)
        || (b instanceof Conflict second && second.code == ErrorCode.STALE_REVISION);
    assertTrue(oneReceipt && oneStale);
    TenantState state = repository.require(created.tenantId()).state();
    assertTrue(state == TenantState.SUSPENDED || state == TenantState.CLOSED);
  }

  static String signedRow(String key, UUID tenant, String slug, String name, Command command,
                          TenantState state, long revision, UUID actor) {
    TenantId tenantId = new TenantId(tenant);
    String digest = TenantLifecycleModel.commandDigest(command, new ActorId(actor),
        command == Command.CREATE ? null : tenantId, slug, name,
        command == Command.CREATE ? 0L : revision - 1L, key(key));
    return journalRow(key, digest, tenant, slug, name, command.name(), state.name(), revision, actor);
  }

  static String journalRow(String key, String digest, UUID tenant, String slug, String name,
                           String command, String state, long revision, UUID actor) {
    Map<String, Object> body = new LinkedHashMap<>();
    body.put("key", key);
    body.put("digest", digest);
    body.put("tenant_id", tenant.toString());
    body.put("slug", slug);
    body.put("display_name", name);
    body.put("command", command);
    body.put("state", state);
    body.put("revision", revision);
    body.put("actor", actor.toString());
    body.put("decision_ref", "synthetic-decision-" + command);
    body.put("policy_ref", "synthetic-tenant-lifecycle-policy");
    body.put("at", NOW.toString());
    return JsonMini.write(body);
  }
}
