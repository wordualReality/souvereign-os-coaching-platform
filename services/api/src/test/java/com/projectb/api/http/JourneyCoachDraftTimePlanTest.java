package com.projectb.api.http;

import static com.projectb.api.http.JourneyPathTest.check;
import static com.projectb.api.http.JourneyPathTest.drafts;
import static com.projectb.api.http.JourneyPathTest.request;

import java.net.http.HttpResponse;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import com.projectb.api.domain.C19TimePlan;
import com.projectb.api.domain.GoalProposalAdapter;
import com.projectb.api.domain.JourneyKernel.Actor;
import com.projectb.api.domain.JourneyKernel.Role;
import com.projectb.api.json.JsonMini;

/**
 * T01-T06 local C19 draft time plan. Does not rerun accepted S01-S07 or C4.
 */
public final class JourneyCoachDraftTimePlanTest {
  private static final String TENANT = JourneyPathTest.TENANT_A;
  private static final String PEER = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
  private static final String GOAL = "Build a calm two-source practice";
  private static final String PROPOSALS = "/project-b/v1/tenants/" + TENANT + "/journeys/draft-proposals";
  private static final String COMMIT = PROPOSALS + "/commit";

  public static void main(String[] args) throws Exception {
    Map<String, Actor> tokens = Map.of(
        "coach-a", new Actor(TENANT, JourneyPathTest.COACH_A, Role.COACH),
        "coach-peer", new Actor(TENANT, PEER, Role.COACH),
        "coach-b", new Actor("22222222-2222-4222-8222-222222222222", JourneyPathTest.COACH_A, Role.COACH),
        "client-a", new Actor(TENANT, JourneyPathTest.CLIENT_A, Role.CLIENT));
    Set<String> consent = Set.of(TENANT + "|" + JourneyPathTest.CLIENT_A);
    checkProposeAndBudget(tokens, consent);
    checkPersistRestartReviewPreview(tokens, consent);
    checkReuseAndLegacy(tokens, consent);
    checkDenials(tokens, consent);
    System.out.println("PASS JourneyCoachDraftTimePlanTest"
        + " t01_propose_budget=true t02_edit_totals=true t03_persist_review_preview=true"
        + " t04_reuse_timing=true t05_invalid_no_write=true t06_legacy_v1=true"
        + " no_title_leak=true test_only=true");
  }

  private static void checkProposeAndBudget(Map<String, Actor> tokens, Set<String> consent) throws Exception {
    Path journal = Files.createTempDirectory("arcava-c19-time-t01").resolve("journal.ndjson");
    JourneyHttpServer server = JourneyHttpServer.start(journal, tokens, consent);
    try {
      int port = server.port();
      HttpResponse<String> preview = request(port, "POST", PROPOSALS, "coach-a", null, proposeBody());
      check(preview.statusCode() == 200, "T01 propose " + preview.body());
      Map<String, Object> proposed = data(preview.body());
      List<Map<String, Object>> steps = objects(proposed.get("steps"));
      check(steps.size() == 3, "T01 three steps");
      check(Long.valueOf(C19TimePlan.CALM_FIXTURE_MINUTES).equals(steps.get(0).get("minutes"))
          && C19TimePlan.FIXTURE.equals(steps.get(0).get("provenance")), "T01 calm fixture");
      check(Long.valueOf(C19TimePlan.FOCUS_FIXTURE_MINUTES).equals(steps.get(1).get("minutes"))
          && C19TimePlan.FIXTURE.equals(steps.get(1).get("provenance")), "T01 focus fixture");
      check(Long.valueOf(C19TimePlan.CALM_FIXTURE_MINUTES).equals(steps.get(2).get("minutes")), "T01 close fixture");
      Map<String, Object> summary = JsonMini.object(JsonMini.object(proposed.get("time_plan")).get("summary"));
      check(Long.valueOf(20).equals(summary.get("known_minutes"))
          && Long.valueOf(0).equals(summary.get("unknown_count"))
          && Boolean.TRUE.equals(summary.get("complete"))
          && "UNSET".equals(summary.get("status"))
          && !summary.containsKey("budget_minutes"), "T01 unset budget summary");

      steps.remove(2);
      HttpResponse<String> equal = save(port, "t01-eq", "Timed equal", steps, timePlan(30, steps, null), null, null);
      check(equal.statusCode() == 201, "T01 save equal " + equal.body());
      Map<String, Object> equalSummary = JsonMini.object(JsonMini.object(data(equal.body()).get("time_plan")).get("summary"));
      check("REMAINING".equals(equalSummary.get("status"))
          && Long.valueOf(15).equals(equalSummary.get("known_minutes"))
          && Long.valueOf(15).equals(equalSummary.get("remaining_minutes")), "T01 remaining");

      HttpResponse<String> exact = save(port, "t01-exact", "Timed exact", steps, timePlan(15, steps, null), null, null);
      check("EXACT".equals(JsonMini.object(JsonMini.object(data(exact.body()).get("time_plan")).get("summary")).get("status")),
          "T01 exact");

      HttpResponse<String> exceeds = save(port, "t01-ex", "Timed exceeds", steps, timePlan(10, steps, null), null, null);
      Map<String, Object> over = JsonMini.object(JsonMini.object(data(exceeds.body()).get("time_plan")).get("summary"));
      check("EXCEEDS".equals(over.get("status")) && Boolean.TRUE.equals(over.get("exceeds"))
          && Long.valueOf(5).equals(over.get("overrun_minutes")), "T01 exceeds does not block save");

      List<Map<String, Object>> mixed = copySteps(steps);
      Map<String, Object> unknownFocus = timeStep(mixed.get(1), null, C19TimePlan.UNKNOWN);
      List<Map<String, Object>> mixedPlan = List.of(timeStep(mixed.get(0), 5L, C19TimePlan.FIXTURE), unknownFocus);
      HttpResponse<String> incomplete = save(port, "t01-inc", "Timed incomplete", mixed, timePlan(10, mixed, mixedPlan), null, null);
      Map<String, Object> inc = JsonMini.object(JsonMini.object(data(incomplete.body()).get("time_plan")).get("summary"));
      check("INCOMPLETE".equals(inc.get("status")) && Long.valueOf(1).equals(inc.get("unknown_count"))
          && Long.valueOf(5).equals(inc.get("known_minutes")), "T01 incomplete");

      HttpResponse<String> unknownOver = save(port, "t01-uo", "Timed unknown over", mixed,
          timePlan(4, mixed, mixedPlan), null, null);
      check("EXCEEDS".equals(JsonMini.object(JsonMini.object(data(unknownOver.body()).get("time_plan")).get("summary")).get("status")),
          "T01 unknown plus overrun");
    } finally {
      server.stop();
    }
  }

  private static void checkPersistRestartReviewPreview(Map<String, Actor> tokens, Set<String> consent)
      throws Exception {
    Path journal = Files.createTempDirectory("arcava-c19-time-t03").resolve("journal.ndjson");
    JourneyHttpServer server = JourneyHttpServer.start(journal, tokens, consent);
    try {
      int port = server.port();
      List<Map<String, Object>> steps = twoSteps(port);
      List<Map<String, Object>> edited = copySteps(steps);
      edited.get(0).put("title", "Coach timed settle");
      Map<String, Object> plan = timePlan(25, edited, List.of(
          timeStep(edited.get(0), 8L, C19TimePlan.COACH),
          timeStep(edited.get(1), 10L, C19TimePlan.FIXTURE)));
      HttpResponse<String> saved = save(port, "t03-save", "Persist timed", edited, plan, null, null);
      check(saved.statusCode() == 201, "T03 save");
      String draftId = JsonMini.text(data(saved.body()).get("draft_id"));
      long revision = JsonMini.integer(data(saved.body()).get("revision"));
      String digest = JsonMini.text(data(saved.body()).get("digest"));
      check(digest != null && !digest.isBlank(), "T03 timed digest");
      HttpResponse<String> reviewed = request(port, "POST", drafts(TENANT) + "/" + draftId + "/local-review",
          "coach-a", "t03-review", JsonMini.write(Map.of("draft_id", draftId, "expected_revision", revision)));
      check(reviewed.statusCode() == 201 && "ACCEPTED".equals(data(reviewed.body()).get("review_state")),
          "T03 review");

      server.stop();
      server = JourneyHttpServer.start(journal, tokens, consent);
      port = server.port();
      HttpResponse<String> loaded = request(port, "GET", drafts(TENANT) + "/" + draftId, "coach-a", null, null);
      Map<String, Object> loadedData = data(loaded.body());
      check(draftId.equals(loadedData.get("draft_id")) && Long.valueOf(revision).equals(loadedData.get("revision")),
          "T03 restart id");
      check("Coach timed settle".equals(objects(loadedData.get("steps")).get(0).get("title")), "T03 restart title");
      check(Long.valueOf(8).equals(objects(loadedData.get("steps")).get(0).get("minutes"))
          && C19TimePlan.COACH.equals(objects(loadedData.get("steps")).get(0).get("provenance")), "T03 restart timing");
      check(GoalProposalAdapter.CALM_HASH.equals(nestedSource(objects(loadedData.get("steps")).get(0), "content_hash")),
          "T03 restart pin");
      check(Long.valueOf(25).equals(JsonMini.object(loadedData.get("time_plan")).get("budget_minutes")),
          "T03 restart budget");
      check("ACCEPTED".equals(loadedData.get("review_state")), "T03 restart keeps review");

      Map<String, Object> timeOnly = timePlan(40, edited, List.of(
          timeStep(edited.get(0), 8L, C19TimePlan.COACH),
          timeStep(edited.get(1), 10L, C19TimePlan.FIXTURE)));
      HttpResponse<String> updated = save(port, "t03-time", "Persist timed", edited, timeOnly, draftId, revision);
      check(updated.statusCode() == 201, "T03 time-only save");
      check(JsonMini.integer(data(updated.body()).get("revision")) > revision, "T03 revision advanced");
      check("INEFFECTIVE".equals(data(updated.body()).get("review_state")), "T03 time edit invalidates review");
      check(!digest.equals(data(updated.body()).get("digest")), "T03 timed digest changes");
      long nextRev = JsonMini.integer(data(updated.body()).get("revision"));
      HttpResponse<String> reviewedAgain = request(port, "POST", drafts(TENANT) + "/" + draftId + "/local-review",
          "coach-a", "t03-review-2", JsonMini.write(Map.of("draft_id", draftId, "expected_revision", nextRev)));
      check(reviewedAgain.statusCode() == 201 && "ACCEPTED".equals(data(reviewedAgain.body()).get("review_state")),
          "T03 review new revision");
      HttpResponse<String> view = request(port, "GET",
          drafts(TENANT) + "/" + draftId + "/client-preview?expected_revision=" + nextRev, "coach-a", null, null);
      check(view.statusCode() == 200 && Boolean.TRUE.equals(data(view.body()).get("preview_only")), "T03 preview");
      check(Long.valueOf(8).equals(objects(data(view.body()).get("steps")).get(0).get("minutes")),
          "T03 preview duration");
      check(Long.valueOf(40).equals(JsonMini.object(JsonMini.object(data(view.body()).get("time_plan")).get("summary"))
          .get("budget_minutes")), "T03 preview summary");
      check(!view.body().contains(GoalProposalAdapter.CALM_HASH)
          && !view.body().contains("review_receipt"), "T03 preview no pins");
    } finally {
      server.stop();
    }
  }

  private static void checkReuseAndLegacy(Map<String, Actor> tokens, Set<String> consent) throws Exception {
    Path journal = Files.createTempDirectory("arcava-c19-time-t04").resolve("journal.ndjson");
    JourneyHttpServer server = JourneyHttpServer.start(journal, tokens, consent);
    try {
      int port = server.port();
      List<Map<String, Object>> steps = twoSteps(port);
      Map<String, Object> plan = timePlan(20, steps, null);
      HttpResponse<String> saved = save(port, "t04-src", "Timed source", steps, plan, null, null);
      String sourceId = JsonMini.text(data(saved.body()).get("draft_id"));
      long sourceRev = JsonMini.integer(data(saved.body()).get("revision"));
      HttpResponse<String> reviewed = request(port, "POST", drafts(TENANT) + "/" + sourceId + "/local-review",
          "coach-a", "t04-src-review", JsonMini.write(Map.of("draft_id", sourceId, "expected_revision", sourceRev)));
      check(reviewed.statusCode() == 201, "T04 source reviewed");
      HttpResponse<String> copied = request(port, "POST", drafts(TENANT) + "/" + sourceId + "/reuse",
          "coach-a", "t04-copy", JsonMini.write(Map.of("expected_revision", sourceRev, "title", "Timed copy")));
      check(copied.statusCode() == 201, "T04 copy");
      Map<String, Object> copy = data(copied.body());
      String copyId = JsonMini.text(copy.get("draft_id"));
      check(!sourceId.equals(copyId), "T04 independent copy");
      check(Long.valueOf(5).equals(objects(copy.get("steps")).get(0).get("minutes")), "T04 copy timing");
      check(Long.valueOf(20).equals(JsonMini.object(copy.get("time_plan")).get("budget_minutes")), "T04 copy budget");
      check("NONE".equals(copy.get("review_state")) && copy.get("review_receipt") == null, "T04 no inherited review");
      HttpResponse<String> original = request(port, "GET", drafts(TENANT) + "/" + sourceId, "coach-a", null, null);
      check(sourceRev == JsonMini.integer(data(original.body()).get("revision"))
          && "ACCEPTED".equals(data(original.body()).get("review_state")), "T04 original unchanged");

      List<Map<String, Object>> edited = copySteps(objects(copy.get("steps")));
      edited.get(0).put("title", "Copy timed settle");
      HttpResponse<String> savedCopy = save(port, "t04-edit", "Timed copy", edited,
          timePlan(20, edited, null), copyId, 1L);
      HttpResponse<String> copyReview = request(port, "POST", drafts(TENANT) + "/" + copyId + "/local-review",
          "coach-a", "t04-copy-review", JsonMini.write(Map.of(
              "draft_id", copyId, "expected_revision", JsonMini.integer(data(savedCopy.body()).get("revision")))));
      check(copyReview.statusCode() == 201, "T04 copy reviewed");
      HttpResponse<String> replayed = request(port, "POST", drafts(TENANT) + "/" + sourceId + "/reuse",
          "coach-a", "t04-copy", JsonMini.write(Map.of("expected_revision", sourceRev, "title", "Timed copy")));
      Map<String, Object> replay = data(replayed.body());
      check(copyId.equals(replay.get("draft_id")), "T04 same copy");
      check(replay.get("revision").equals(data(savedCopy.body()).get("revision")), "T04 replay revision");
      check("Copy timed settle".equals(objects(replay.get("steps")).get(0).get("title")), "T04 replay title");
      check(Long.valueOf(5).equals(objects(replay.get("steps")).get(0).get("minutes")), "T04 replay minutes");
      check(String.valueOf(replay.get("digest")).equals(String.valueOf(
          JsonMini.object(replay.get("review_receipt")).get("digest"))), "T04 receipt digest");
      check("ACCEPTED".equals(replay.get("review_state")), "T04 replay review");

      HttpResponse<String> legacy = save(port, "t06-legacy", "Legacy no time", twoSteps(port), null, null, null);
      check(legacy.statusCode() == 201 && data(legacy.body()).get("time_plan") == null, "T06 no time_plan");
      String legacyId = JsonMini.text(data(legacy.body()).get("draft_id"));
      long legacyRev = JsonMini.integer(data(legacy.body()).get("revision"));
      String v1 = JsonMini.text(data(legacy.body()).get("digest"));
      check(v1 != null && v1.matches("[0-9a-f]{64}"), "T06 v1 digest");
      HttpResponse<String> legacyReview = request(port, "POST", drafts(TENANT) + "/" + legacyId + "/local-review",
          "coach-a", "t06-review", JsonMini.write(Map.of("draft_id", legacyId, "expected_revision", legacyRev)));
      check(legacyReview.statusCode() == 201 && v1.equals(data(legacyReview.body()).get("digest")),
          "T06 v1 receipt");
      HttpResponse<String> reloaded = request(port, "GET", drafts(TENANT) + "/" + legacyId, "coach-a", null, null);
      check(data(reloaded.body()).get("time_plan") == null
          && objects(data(reloaded.body()).get("steps")).get(0).get("minutes") == null, "T06 load unknown time");
      HttpResponse<String> publish = request(port, "POST", drafts(TENANT) + "/" + legacyId + "/publish",
          "coach-a", "t06-publish", "{\"expected_draft_version\":" + legacyRev + "}");
      check(publish.statusCode() == 403 && publish.body().contains("FORBIDDEN")
          && !publish.body().contains("\"data\""), "T06 C19 publish denied");
    } finally {
      server.stop();
    }
  }

  private static void checkDenials(Map<String, Actor> tokens, Set<String> consent) throws Exception {
    Path journal = Files.createTempDirectory("arcava-c19-time-t05").resolve("journal.ndjson");
    Files.writeString(journal, "");
    JourneyHttpServer server = JourneyHttpServer.start(journal, tokens, consent);
    try {
      int port = server.port();
      List<Map<String, Object>> steps = twoSteps(port);
      HttpResponse<String> saved = save(port, "t05-ok", "Deny timed", steps, timePlan(20, steps, null), null, null);
      String draftId = JsonMini.text(data(saved.body()).get("draft_id"));
      long revision = JsonMini.integer(data(saved.body()).get("revision"));
      byte[] before = Files.readAllBytes(journal);

      deny(port, journal, "t05-neg", "Deny timed", steps, timePlanRaw(-1, steps), null, null, "negative budget");
      deny(port, journal, "t05-frac", "Deny timed", steps, Map.of(
          "schema", C19TimePlan.SCHEMA, "budget_minutes", "12.5", "steps", defaultPlanSteps(steps)), null, null,
          "fractional");
      deny(port, journal, "t05-over", "Deny timed", steps, timePlan(10081, steps, null), null, null, "overflow");
      Map<String, Object> zeroMinutes = timePlan(20, steps, List.of(
          timeStep(steps.get(0), 0L, C19TimePlan.COACH),
          timeStep(steps.get(1), 10L, C19TimePlan.FIXTURE)));
      deny(port, journal, "t05-zero", "Deny timed", steps, zeroMinutes, draftId, revision, "zero minutes");
      Map<String, Object> foreign = timePlan(20, steps, List.of(
          timeStep(steps.get(0), 5L, C19TimePlan.FIXTURE),
          Map.of("step_id", UUID.randomUUID().toString(), "minutes", 10L, "provenance", C19TimePlan.COACH)));
      deny(port, journal, "t05-foreign", "Deny timed", steps, foreign, draftId, revision, "foreign step");
      Map<String, Object> extra = new LinkedHashMap<>(timePlan(20, steps, null));
      extra.put("known_minutes", 15L);
      deny(port, journal, "t05-derived", "Deny timed", steps, extra, draftId, revision, "client totals");
      Map<String, Object> fixtureLie = timePlan(20, steps, List.of(
          timeStep(steps.get(0), 9L, C19TimePlan.FIXTURE),
          timeStep(steps.get(1), 10L, C19TimePlan.FIXTURE)));
      deny(port, journal, "t05-fixture", "Deny timed", steps, fixtureLie, draftId, revision, "false fixture");

      HttpResponse<String> stale = save(port, "t05-stale", "Deny timed", steps, timePlan(20, steps, null),
          draftId, revision + 3);
      check(stale.statusCode() == 409, "T05 stale revision");
      check(java.util.Arrays.equals(before, Files.readAllBytes(journal)), "T05 stale is not a write");

      HttpResponse<String> peer = request(port, "GET", drafts(TENANT) + "/" + draftId, "coach-peer", null, null);
      check(peer.statusCode() == 403 && !peer.body().contains("\"data\""), "T06 peer owner");
      HttpResponse<String> client = request(port, "GET", drafts(TENANT) + "/" + draftId, "client-a", null, null);
      check(client.statusCode() == 403, "T06 client");
      HttpResponse<String> foreignCoach = request(port, "GET", drafts(TENANT) + "/" + draftId, "coach-b", null, null);
      check(foreignCoach.statusCode() == 403, "T06 foreign tenant");
    } finally {
      server.stop();
    }
  }

  private static void deny(int port, Path journal, String key, String title, List<Map<String, Object>> steps,
                           Map<String, Object> timePlan, String draftId, Long revision, String label)
      throws Exception {
    byte[] before = Files.readAllBytes(journal);
    HttpResponse<String> denied = save(port, key, title, steps, timePlan, draftId, revision);
    check(denied.statusCode() == 422 && !denied.body().contains("\"data\"")
          && !denied.body().contains(GoalProposalAdapter.CALM_HASH),
        "T05 " + label + " " + denied.statusCode() + " " + denied.body());
    check(java.util.Arrays.equals(before, Files.readAllBytes(journal)), "T05 " + label + " no write");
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
    Map<String, Object> body = new LinkedHashMap<>();
    body.put("learning_goal", GOAL);
    body.put("title", title);
    body.put("steps", steps);
    if (timePlan != null) body.put("time_plan", timePlan);
    if (draftId != null) body.put("draft_id", draftId);
    if (revision != null) body.put("expected_revision", revision);
    return request(port, "POST", COMMIT, "coach-a", key, JsonMini.write(body));
  }

  private static Map<String, Object> timePlan(long budget, List<Map<String, Object>> steps,
                                              List<Map<String, Object>> planSteps) {
    Map<String, Object> json = new LinkedHashMap<>();
    json.put("schema", C19TimePlan.SCHEMA);
    json.put("budget_minutes", budget);
    json.put("steps", planSteps != null ? planSteps : defaultPlanSteps(steps));
    return json;
  }

  private static Map<String, Object> timePlanRaw(long budget, List<Map<String, Object>> steps) {
    Map<String, Object> json = new LinkedHashMap<>();
    json.put("schema", C19TimePlan.SCHEMA);
    json.put("budget_minutes", budget);
    json.put("steps", defaultPlanSteps(steps));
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

  private static List<Map<String, Object>> copySteps(List<Map<String, Object>> steps) {
    List<Map<String, Object>> copy = new ArrayList<>();
    for (Map<String, Object> step : steps) copy.add(new LinkedHashMap<>(step));
    return copy;
  }

  @SuppressWarnings("unchecked")
  private static String nestedSource(Map<String, Object> step, String key) {
    Object source = step.get("source");
    if (!(source instanceof Map<?, ?> map)) return "";
    Object value = ((Map<String, Object>) map).get(key);
    return value == null ? "" : String.valueOf(value);
  }
}
