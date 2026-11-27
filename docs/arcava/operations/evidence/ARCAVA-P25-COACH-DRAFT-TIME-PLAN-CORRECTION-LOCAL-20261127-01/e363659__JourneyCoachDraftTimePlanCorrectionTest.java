package com.projectb.api.http;

import static com.projectb.api.http.JourneyPathTest.check;
import static com.projectb.api.http.JourneyPathTest.drafts;
import static com.projectb.api.http.JourneyPathTest.request;
import static com.projectb.api.http.JourneyPathTest.updateBody;

import java.net.http.HttpResponse;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import com.projectb.api.domain.C19TimePlan;
import com.projectb.api.domain.GoalProposalAdapter;
import com.projectb.api.domain.JourneyKernel.Actor;
import com.projectb.api.domain.JourneyKernel.Role;
import com.projectb.api.json.JsonMini;

/**
 * Same-QS D1-D3 for C19 draft time plan. Does not rerun accepted T01-T06 or C4.
 */
public final class JourneyCoachDraftTimePlanCorrectionTest {
  private static final String TENANT = JourneyPathTest.TENANT_A;
  private static final String GOAL = "Build a calm two-source practice";
  private static final String PROPOSALS = "/project-b/v1/tenants/" + TENANT + "/journeys/draft-proposals";
  private static final String COMMIT = PROPOSALS + "/commit";

  public static void main(String[] args) throws Exception {
    Map<String, Actor> tokens = Map.of(
        "coach-a", new Actor(TENANT, JourneyPathTest.COACH_A, Role.COACH));
    Set<String> consent = Set.of(TENANT + "|" + JourneyPathTest.CLIENT_A);
    checkCreateReplayUsesPersistedPlan(tokens, consent);
    checkConcurrentTimingSnapshot(tokens, consent);
    checkGenericPatchAndTypedOmit(tokens, consent);
    System.out.println("PASS JourneyCoachDraftTimePlanCorrectionTest"
        + " d1_create_replay_persisted=true d1_concurrent_timing_snapshot=true"
        + " d2_patch_and_typed_omit=true no_title_leak=true test_only=true");
  }

  private static void checkCreateReplayUsesPersistedPlan(Map<String, Actor> tokens, Set<String> consent)
      throws Exception {
    Path journal = Files.createTempDirectory("arcava-c19-time-d1-replay").resolve("journal.ndjson");
    JourneyHttpServer server = JourneyHttpServer.start(journal, tokens, consent);
    try {
      int port = server.port();
      List<Map<String, Object>> steps = twoSteps(port);
      HttpResponse<String> created = save(port, "d1-create", "Timed replay", steps, timePlan(20, steps, null),
          null, null);
      check(created.statusCode() == 201, "D1 create " + created.body());
      String draftId = JsonMini.text(data(created.body()).get("draft_id"));
      long revision = JsonMini.integer(data(created.body()).get("revision"));
      HttpResponse<String> updated = save(port, "d1-time", "Timed replay", steps, timePlan(40, steps, null),
          draftId, revision);
      check(updated.statusCode() == 201, "D1 time-only " + updated.body());
      Map<String, Object> persisted = data(updated.body());
      HttpResponse<String> replayed = save(port, "d1-create", "Timed replay", steps, timePlan(20, steps, null),
          null, null);
      check(replayed.statusCode() == 201, "D1 create-key replay " + replayed.body());
      Map<String, Object> replay = data(replayed.body());
      checkInternallyCoherent(replay, "D1 replay");
      check(sameObservedSnapshot(replay, persisted), "D1 replay is persisted current not submitted 20");
      check(Long.valueOf(40).equals(JsonMini.object(replay.get("time_plan")).get("budget_minutes")),
          "D1 replay budget");
    } finally {
      server.stop();
    }
  }

  private static void checkConcurrentTimingSnapshot(Map<String, Actor> tokens, Set<String> consent)
      throws Exception {
    Path journal = Files.createTempDirectory("arcava-c19-time-d1-conc").resolve("journal.ndjson");
    JourneyHttpServer server = JourneyHttpServer.start(journal, tokens, consent);
    ExecutorService pool = Executors.newFixedThreadPool(4);
    try {
      int port = server.port();
      List<Map<String, Object>> steps = twoSteps(port);
      HttpResponse<String> saved = save(port, "d1-src", "Timed concurrent", steps, timePlan(20, steps, null),
          null, null);
      String draftId = JsonMini.text(data(saved.body()).get("draft_id"));
      long revision = JsonMini.integer(data(saved.body()).get("revision"));
      HttpResponse<String> reviewed = request(port, "POST", drafts(TENANT) + "/" + draftId + "/local-review",
          "coach-a", "d1-src-review", JsonMini.write(Map.of("draft_id", draftId, "expected_revision", revision)));
      check(reviewed.statusCode() == 201, "D1 source reviewed");
      HttpResponse<String> loaded = request(port, "GET", drafts(TENANT) + "/" + draftId, "coach-a", null, null);
      Map<String, Object> pre = data(loaded.body());
      checkInternallyCoherent(pre, "D1 pre");
      check(Long.valueOf(20).equals(JsonMini.object(pre.get("time_plan")).get("budget_minutes")), "D1 pre budget");

      CyclicBarrier barrier = new CyclicBarrier(4);
      CountDownLatch done = new CountDownLatch(4);
      AtomicReference<Exception> failure = new AtomicReference<>();
      AtomicReference<HttpResponse<String>> saveRef = new AtomicReference<>();
      AtomicReference<HttpResponse<String>> getRef = new AtomicReference<>();
      AtomicReference<HttpResponse<String>> previewRef = new AtomicReference<>();
      AtomicReference<HttpResponse<String>> reuseRef = new AtomicReference<>();

      pool.execute(() -> {
        try {
          barrier.await(8, TimeUnit.SECONDS);
          saveRef.set(save(port, "d1-conc-time", "Timed concurrent", steps, timePlan(40, steps, null),
              draftId, revision));
        } catch (Exception error) {
          failure.compareAndSet(null, error);
        } finally {
          done.countDown();
        }
      });
      pool.execute(() -> {
        try {
          barrier.await(8, TimeUnit.SECONDS);
          getRef.set(request(port, "GET", drafts(TENANT) + "/" + draftId, "coach-a", null, null));
        } catch (Exception error) {
          failure.compareAndSet(null, error);
        } finally {
          done.countDown();
        }
      });
      pool.execute(() -> {
        try {
          barrier.await(8, TimeUnit.SECONDS);
          previewRef.set(request(port, "GET",
              drafts(TENANT) + "/" + draftId + "/client-preview?expected_revision=" + revision,
              "coach-a", null, null));
        } catch (Exception error) {
          failure.compareAndSet(null, error);
        } finally {
          done.countDown();
        }
      });
      pool.execute(() -> {
        try {
          barrier.await(8, TimeUnit.SECONDS);
          reuseRef.set(request(port, "POST", drafts(TENANT) + "/" + draftId + "/reuse",
              "coach-a", "d1-conc-copy", JsonMini.write(Map.of(
                  "expected_revision", revision, "title", "Timed concurrent copy"))));
        } catch (Exception error) {
          failure.compareAndSet(null, error);
        } finally {
          done.countDown();
        }
      });
      check(done.await(8, TimeUnit.SECONDS), "D1 concurrent joined");
      check(failure.get() == null, "D1 no thread error " + failure.get());

      HttpResponse<String> timeSave = saveRef.get();
      check(timeSave != null && timeSave.statusCode() == 201, "D1 concurrent time save");
      Map<String, Object> post = data(timeSave.body());
      checkInternallyCoherent(post, "D1 post-save");
      check(Long.valueOf(40).equals(JsonMini.object(post.get("time_plan")).get("budget_minutes")),
          "D1 post budget");

      HttpResponse<String> concurrentGet = getRef.get();
      check(concurrentGet != null && concurrentGet.statusCode() == 200, "D1 concurrent GET");
      Map<String, Object> loadedConcurrent = data(concurrentGet.body());
      checkInternallyCoherent(loadedConcurrent, "D1 concurrent load");
      boolean getPre = sameObservedSnapshot(loadedConcurrent, pre);
      boolean getPost = sameObservedSnapshot(loadedConcurrent, post);
      check(getPre ^ getPost, "D1 load matches exactly one complete snapshot");

      HttpResponse<String> preview = previewRef.get();
      check(preview != null, "D1 concurrent preview");
      if (preview.statusCode() == 200) {
        Map<String, Object> previewData = data(preview.body());
        checkPreviewCoherent(previewData, "D1 preview");
        check(Long.valueOf(revision).equals(previewData.get("revision")), "D1 preview revision N");
        check(Long.valueOf(20).equals(JsonMini.object(JsonMini.object(previewData.get("time_plan"))
            .get("summary")).get("budget_minutes")), "D1 preview keeps N budget");
        check(timingFingerprint(previewData).equals(previewTimingFingerprint(pre)),
            "D1 preview timing matches pre");
      } else {
        check(preview.statusCode() == 409, "D1 preview stale after later revision " + preview.statusCode());
      }

      HttpResponse<String> reused = reuseRef.get();
      check(reused != null && (reused.statusCode() == 201 || reused.statusCode() == 409),
          "D1 concurrent reuse " + (reused == null ? "null" : reused.statusCode()));
      if (reused.statusCode() == 201) {
        Map<String, Object> copy = data(reused.body());
        checkInternallyCoherent(copy, "D1 reuse copy");
        boolean copyPre = timingFingerprint(copy).equals(timingFingerprint(pre));
        boolean copyPost = timingFingerprint(copy).equals(timingFingerprint(post));
        check(copyPre ^ copyPost, "D1 reuse timing matches exactly one source snapshot");
      }

      HttpResponse<String> after = request(port, "GET", drafts(TENANT) + "/" + draftId, "coach-a", null, null);
      Map<String, Object> current = data(after.body());
      checkInternallyCoherent(current, "D1 after");
      check(sameObservedSnapshot(current, post), "D1 after matches post-save");
      HttpResponse<String> reviewedAgain = request(port, "POST",
          drafts(TENANT) + "/" + draftId + "/local-review", "coach-a", "d1-src-review-2",
          JsonMini.write(Map.of("draft_id", draftId, "expected_revision", current.get("revision"))));
      check(reviewedAgain.statusCode() == 201, "D1 review after bounded join");
      Map<String, Object> accepted = data(reviewedAgain.body());
      checkInternallyCoherent(accepted, "D1 review snapshot");
      check(timingFingerprint(accepted).equals(timingFingerprint(post)), "D1 review keeps post timing");
    } finally {
      pool.shutdownNow();
      server.stop();
    }
  }

  private static void checkGenericPatchAndTypedOmit(Map<String, Actor> tokens, Set<String> consent)
      throws Exception {
    Path journal = Files.createTempDirectory("arcava-c19-time-d2").resolve("journal.ndjson");
    Files.writeString(journal, "");
    JourneyHttpServer server = JourneyHttpServer.start(journal, tokens, consent);
    try {
      int port = server.port();
      List<Map<String, Object>> steps = twoSteps(port);
      HttpResponse<String> saved = save(port, "d2-ok", "Timed protected", steps, timePlan(20, steps, null),
          null, null);
      check(saved.statusCode() == 201, "D2 timed create");
      String draftId = JsonMini.text(data(saved.body()).get("draft_id"));
      long revision = JsonMini.integer(data(saved.body()).get("revision"));
      String digest = JsonMini.text(data(saved.body()).get("digest"));
      Map<String, Object> original = data(saved.body());
      byte[] before = Files.readAllBytes(journal);

      denyPatch(port, journal, draftId, updateBody(revision), "generic PA05 PATCH");
      denyPatch(port, journal, draftId, patchBody(revision, "Timed protected", steps, List.of()),
          "empty producer_phases");
      denyPatch(port, journal, draftId, patchBody(revision, "Timed protected", steps, null),
          "omitted producer_phases");
      denyPatch(port, journal, draftId, patchBody(revision, "Timed protected", steps, List.of(
          Map.of("c19_time_plan", Map.of("schema", "nope")))), "malformed envelope");
      denyPatch(port, journal, draftId, patchBody(revision, "Timed protected", steps, List.of(
          Map.of("c19_time_plan", timePlan(20, steps, List.of(
              timeStep(steps.get(0), 5L, C19TimePlan.FIXTURE),
              Map.of("step_id", "not-a-step", "minutes", 10L, "provenance", C19TimePlan.COACH)))))),
          "inconsistent envelope");

      HttpResponse<String> omitted = save(port, "d2-omit", "Timed protected", steps, null, draftId, revision);
      check(omitted.statusCode() == 422 && !omitted.body().contains("\"data\""), "D2 typed omit");
      check(Arrays.equals(before, Files.readAllBytes(journal)), "D2 typed omit no write");

      String nullPlan = typedBody(steps, "Timed protected", draftId, revision, null)
          .replace("\"title\":\"Timed protected\"", "\"title\":\"Timed protected\",\"time_plan\":null");
      HttpResponse<String> nulled = request(port, "POST", COMMIT, "coach-a", "d2-null", nullPlan);
      check(nulled.statusCode() == 422 && !nulled.body().contains("\"data\""), "D2 typed null plan");
      check(Arrays.equals(before, Files.readAllBytes(journal)), "D2 typed null no write");

      String fractional = typedBody(steps, "Timed protected", draftId, revision, timePlan(20, steps, null))
          .replace("\"budget_minutes\":20", "\"budget_minutes\":12.5");
      HttpResponse<String> rawFrac = request(port, "POST", COMMIT, "coach-a", "d2-frac", fractional);
      check(rawFrac.statusCode() == 422 && !rawFrac.body().contains("\"data\""), "D2 raw 12.5");
      check(Arrays.equals(before, Files.readAllBytes(journal)), "D2 raw 12.5 no write");

      Map<String, Object> duplicate = timePlan(20, steps, List.of(
          timeStep(steps.get(0), 5L, C19TimePlan.FIXTURE),
          timeStep(steps.get(0), 5L, C19TimePlan.FIXTURE),
          timeStep(steps.get(1), 10L, C19TimePlan.FIXTURE)));
      HttpResponse<String> dup = save(port, "d2-dup", "Timed protected", steps, duplicate, draftId, revision);
      check(dup.statusCode() == 422, "D2 duplicate time row");
      check(Arrays.equals(before, Files.readAllBytes(journal)), "D2 duplicate no write");

      Map<String, Object> unknownProv = timePlan(20, steps, List.of(
          timeStep(steps.get(0), 5L, "CLIENT_GUESS"),
          timeStep(steps.get(1), 10L, C19TimePlan.FIXTURE)));
      HttpResponse<String> unknown = save(port, "d2-prov", "Timed protected", steps, unknownProv, draftId, revision);
      check(unknown.statusCode() == 422, "D2 unknown provenance");
      check(Arrays.equals(before, Files.readAllBytes(journal)), "D2 provenance no write");

      HttpResponse<String> overflow = save(port, "d2-over", "Timed protected", steps,
          timePlan(10081, steps, null), draftId, revision);
      check(overflow.statusCode() == 422, "D2 existing overflow");
      check(Arrays.equals(before, Files.readAllBytes(journal)), "D2 overflow no write");

      HttpResponse<String> loaded = request(port, "GET", drafts(TENANT) + "/" + draftId, "coach-a", null, null);
      Map<String, Object> still = data(loaded.body());
      check(sameObservedSnapshot(still, original), "D2 GET unchanged");
      check(digest.equals(still.get("digest")), "D2 digest unchanged");

      HttpResponse<String> untimed = save(port, "d2-legacy", "Legacy no time", twoSteps(port), null, null, null);
      check(untimed.statusCode() == 201 && data(untimed.body()).get("time_plan") == null, "D2 untimed create");
      String untimedId = JsonMini.text(data(untimed.body()).get("draft_id"));
      long untimedRev = JsonMini.integer(data(untimed.body()).get("revision"));
      HttpResponse<String> legacyPatch = request(port, "PATCH", drafts(TENANT) + "/" + untimedId,
          "coach-a", null, updateBody(untimedRev));
      check(legacyPatch.statusCode() == 200, "D2 untimed generic PATCH remains");

      HttpResponse<String> injected = request(port, "PATCH", drafts(TENANT) + "/" + untimedId,
          "coach-a", null, patchBody(3, "Legacy no time", steps, List.of(
              Map.of("c19_time_plan", timePlan(20, steps, null)))));
      check(injected.statusCode() == 422, "D2 envelope injection denied on untimed");

      server.stop();
      server = JourneyHttpServer.start(journal, tokens, consent);
      port = server.port();
      HttpResponse<String> restarted = request(port, "GET", drafts(TENANT) + "/" + draftId, "coach-a", null, null);
      check(sameObservedSnapshot(data(restarted.body()), original), "D2 restart unchanged");
    } finally {
      server.stop();
    }
  }

  private static void denyPatch(int port, Path journal, String draftId, String body, String label)
      throws Exception {
    byte[] before = Files.readAllBytes(journal);
    HttpResponse<String> denied = request(port, "PATCH", drafts(TENANT) + "/" + draftId, "coach-a", null, body);
    check(denied.statusCode() == 422 && !denied.body().contains("\"data\""),
        "D2 " + label + " " + denied.statusCode() + " " + denied.body());
    check(Arrays.equals(before, Files.readAllBytes(journal)), "D2 " + label + " no write");
  }

  private static void checkInternallyCoherent(Map<String, Object> view, String label) {
    check(view.get("revision") != null && view.get("title") != null, label + " revision/title");
    check(!objects(view.get("steps")).isEmpty(), label + " steps");
    Object receiptValue = view.get("review_receipt");
    String state = String.valueOf(view.get("review_state"));
    if ("ACCEPTED".equals(state)) {
      check(receiptValue != null && view.get("digest") != null, label + " accepted has receipt/digest");
    }
    if (receiptValue != null) {
      Map<String, Object> receipt = JsonMini.object(receiptValue);
      check(String.valueOf(view.get("digest")).equals(String.valueOf(receipt.get("digest"))),
          label + " digest matches receipt");
      check(view.get("revision").equals(receipt.get("revision")), label + " receipt revision matches view");
    } else {
      check(!"ACCEPTED".equals(state), label + " accepted requires receipt");
    }
    Object planValue = view.get("time_plan");
    if (planValue != null) {
      Map<String, Object> plan = JsonMini.object(planValue);
      Map<String, Object> summary = JsonMini.object(plan.get("summary"));
      check(plan.get("budget_minutes") == null || summary.get("budget_minutes") == null
              || plan.get("budget_minutes").equals(summary.get("budget_minutes")),
          label + " budget matches summary");
    }
  }

  private static void checkPreviewCoherent(Map<String, Object> view, String label) {
    check(Boolean.TRUE.equals(view.get("preview_only")), label + " preview_only");
    check(view.get("revision") != null, label + " revision");
    check(view.get("time_plan") != null, label + " time_plan");
    check(!objects(view.get("steps")).isEmpty(), label + " steps");
  }

  private static boolean sameObservedSnapshot(Map<String, Object> left, Map<String, Object> right) {
    return String.valueOf(left.get("revision")).equals(String.valueOf(right.get("revision")))
        && String.valueOf(left.get("digest")).equals(String.valueOf(right.get("digest")))
        && String.valueOf(left.get("review_state")).equals(String.valueOf(right.get("review_state")))
        && receiptFingerprint(left.get("review_receipt")).equals(receiptFingerprint(right.get("review_receipt")))
        && timingFingerprint(left).equals(timingFingerprint(right));
  }

  private static String timingFingerprint(Map<String, Object> view) {
    Object planValue = view.get("time_plan");
    String budget = "none";
    if (planValue instanceof Map<?, ?>) budget = String.valueOf(JsonMini.object(planValue).get("budget_minutes"));
    List<String> rows = new ArrayList<>();
    for (Map<String, Object> step : objects(view.get("steps"))) {
      rows.add(JsonMini.text(step.get("step_id")) + "|" + String.valueOf(step.get("minutes"))
          + "|" + String.valueOf(step.get("provenance")));
    }
    return budget + "/" + rows;
  }

  private static String previewTimingFingerprint(Map<String, Object> owned) {
    return timingFingerprint(owned);
  }

  private static String receiptFingerprint(Object receiptValue) {
    if (receiptValue == null) return "none";
    Map<String, Object> receipt = JsonMini.object(receiptValue);
    return String.valueOf(receipt.get("revision")) + "|" + String.valueOf(receipt.get("digest"))
        + "|" + String.valueOf(receipt.get("review_state"));
  }

  private static List<Map<String, Object>> twoSteps(int port) throws Exception {
    HttpResponse<String> preview = request(port, "POST", PROPOSALS, "coach-a", null, proposeBody());
    List<Map<String, Object>> steps = objects(data(preview.body()).get("steps"));
    steps.remove(2);
    return steps;
  }

  private static HttpResponse<String> save(int port, String key, String title, List<Map<String, Object>> steps,
                                           Map<String, Object> timePlan, String draftId, Long revision)
      throws Exception {
    return request(port, "POST", COMMIT, "coach-a", key, typedBody(steps, title, draftId, revision, timePlan));
  }

  private static String typedBody(List<Map<String, Object>> steps, String title, String draftId, Long revision,
                                  Map<String, Object> timePlan) {
    Map<String, Object> body = new LinkedHashMap<>();
    body.put("learning_goal", GOAL);
    body.put("title", title);
    body.put("steps", steps);
    if (timePlan != null) body.put("time_plan", timePlan);
    if (draftId != null) body.put("draft_id", draftId);
    if (revision != null) body.put("expected_revision", revision);
    return JsonMini.write(body);
  }

  private static String patchBody(long revision, String title, List<Map<String, Object>> steps,
                                  Object producerPhases) {
    List<Map<String, Object>> phaseSteps = new ArrayList<>();
    for (Map<String, Object> step : steps) {
      String candidate = nestedSource(step, "candidate_id");
      String version = nestedSource(step, "version");
      String hash = nestedSource(step, "content_hash");
      Map<String, Object> row = new LinkedHashMap<>();
      row.put("step_id", step.get("step_id"));
      row.put("title", step.get("title"));
      row.put("canonical_refs", List.of(Map.of(
          "ref_type", "protocol",
          "ref_id", candidate + "@" + version,
          "version", hash)));
      row.put("acceptance", Map.of("receipt_sha256", hash, "approved", true, "rights_granted", true));
      phaseSteps.add(row);
    }
    Map<String, Object> body = new LinkedHashMap<>();
    body.put("title", title);
    body.put("expected_revision", revision);
    body.put("phases", List.of(Map.of("title", "C19 outline", "steps", phaseSteps)));
    if (producerPhases != null) body.put("producer_phases", producerPhases);
    return JsonMini.write(body);
  }

  private static Map<String, Object> timePlan(long budget, List<Map<String, Object>> steps,
                                              List<Map<String, Object>> planSteps) {
    Map<String, Object> json = new LinkedHashMap<>();
    json.put("schema", C19TimePlan.SCHEMA);
    json.put("budget_minutes", budget);
    json.put("steps", planSteps != null ? planSteps : defaultPlanSteps(steps));
    return json;
  }

  private static List<Map<String, Object>> defaultPlanSteps(List<Map<String, Object>> steps) {
    List<Map<String, Object>> rows = new ArrayList<>();
    for (Map<String, Object> step : steps) {
      String candidate = nestedSource(step, "candidate_id");
      long minutes = GoalProposalAdapter.FOCUS_ID.equals(candidate)
          ? C19TimePlan.FOCUS_FIXTURE_MINUTES : C19TimePlan.CALM_FIXTURE_MINUTES;
      rows.add(timeStep(step, minutes, C19TimePlan.FIXTURE));
    }
    return rows;
  }

  private static Map<String, Object> timeStep(Map<String, Object> step, Long minutes, String provenance) {
    Map<String, Object> row = new LinkedHashMap<>();
    row.put("step_id", step.get("step_id"));
    row.put("provenance", provenance);
    if (minutes != null) row.put("minutes", minutes);
    return row;
  }

  private static String proposeBody() {
    return JsonMini.write(Map.of("learning_goal", GOAL,
        "candidate_ids", List.of(GoalProposalAdapter.CALM_ID, GoalProposalAdapter.FOCUS_ID)));
  }

  @SuppressWarnings("unchecked")
  private static Map<String, Object> data(String json) {
    return JsonMini.object(JsonMini.object(JsonMini.parse(json)).get("data"));
  }

  @SuppressWarnings("unchecked")
  private static List<Map<String, Object>> objects(Object value) {
    if (!(value instanceof List<?> list)) throw new AssertionError("list required");
    List<Map<String, Object>> rows = new ArrayList<>();
    for (Object item : list) rows.add((Map<String, Object>) item);
    return rows;
  }

  @SuppressWarnings("unchecked")
  private static String nestedSource(Map<String, Object> step, String key) {
    Object source = step.get("source");
    if (!(source instanceof Map<?, ?> map)) return "";
    Object value = ((Map<String, Object>) map).get(key);
    return value == null ? "" : String.valueOf(value);
  }
}
