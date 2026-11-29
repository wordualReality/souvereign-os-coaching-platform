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
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import com.projectb.api.domain.C19GoalContext;
import com.projectb.api.domain.C19MaterialRefs;
import com.projectb.api.domain.C19TimePlan;
import com.projectb.api.domain.GoalProposalAdapter;
import com.projectb.api.domain.JourneyKernel.Actor;
import com.projectb.api.domain.JourneyKernel.Role;
import com.projectb.api.json.JsonMini;

/**
 * G01-G06 local C19 learning-goal and available-source plan.
 * Does not rerun accepted M01-M06, M-D1, T01-T06, D1-D3, C4 or S01-S07.
 */
public final class JourneyCoachGoalSourcePlanTest {
  private static final String TENANT = JourneyPathTest.TENANT_A;
  private static final String PEER = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
  private static final String GOAL = "Build a calm two-source practice";
  private static final String GOAL_EDIT = "Keep an unassessed coach intent";
  private static final String PROPOSALS = "/project-b/v1/tenants/" + TENANT + "/journeys/draft-proposals";
  private static final String COMMIT = PROPOSALS + "/commit";
  private static final String YT = "https://www.youtube.com/watch?v=arcavaLocal";

  public static void main(String[] args) throws Exception {
    Map<String, Actor> tokens = Map.of(
        "coach-a", new Actor(TENANT, JourneyPathTest.COACH_A, Role.COACH),
        "coach-peer", new Actor(TENANT, PEER, Role.COACH),
        "coach-b", new Actor("22222222-2222-4222-8222-222222222222", JourneyPathTest.COACH_A, Role.COACH),
        "client-a", new Actor(TENANT, JourneyPathTest.CLIENT_A, Role.CLIENT));
    Set<String> consent = Set.of(TENANT + "|" + JourneyPathTest.CLIENT_A);
    checkProposePersistPreviewReuse(tokens, consent);
    checkInvalidAndProtected(tokens, consent);
    checkLegacyAndPa05(tokens, consent);
    System.out.println("PASS JourneyCoachGoalSourcePlanTest"
        + " g01_templates=true g02_persist_review=true g03_preview_reuse=true"
        + " g04_invalid_no_write=true g05_omit_patch=true g06_legacy_pa05=true"
        + " test_only=true");
  }

  private static void checkProposePersistPreviewReuse(Map<String, Actor> tokens, Set<String> consent)
      throws Exception {
    Path journal = Files.createTempDirectory("arcava-c19-goal-g01").resolve("journal.ndjson");
    JourneyHttpServer server = JourneyHttpServer.start(journal, tokens, consent);
    ExecutorService pool = Executors.newFixedThreadPool(4);
    try {
      int port = server.port();
      Map<String, Object> both = data(propose(port, GOAL, List.of(
          GoalProposalAdapter.CALM_ID, GoalProposalAdapter.FOCUS_ID)).body());
      List<Map<String, Object>> bothSteps = objects(both.get("steps"));
      check(bothSteps.size() == 3, "G01 both three steps");
      check(source(bothSteps.get(0)).equals(GoalProposalAdapter.CALM_ID)
          && source(bothSteps.get(1)).equals(GoalProposalAdapter.FOCUS_ID)
          && source(bothSteps.get(2)).equals(GoalProposalAdapter.CALM_ID), "G01 both pins");
      check(C19GoalContext.TEMPLATE_BOTH.equals(context(both).get("fixture_template")), "G01 both template");
      check(C19GoalContext.GAP.equals(both.get("gap")), "G01 honest gap");
      check(Long.valueOf(5).equals(bothSteps.get(0).get("minutes"))
          && Long.valueOf(10).equals(bothSteps.get(1).get("minutes"))
          && Long.valueOf(5).equals(bothSteps.get(2).get("minutes")), "G01 both durations");

      Map<String, Object> calm = data(propose(port, GOAL, List.of(GoalProposalAdapter.CALM_ID)).body());
      List<Map<String, Object>> calmSteps = objects(calm.get("steps"));
      check(calmSteps.size() == 2, "G01 calm two steps");
      check(source(calmSteps.get(0)).equals(GoalProposalAdapter.CALM_ID)
          && source(calmSteps.get(1)).equals(GoalProposalAdapter.CALM_ID), "G01 calm pins");
      check(C19GoalContext.TEMPLATE_CALM.equals(context(calm).get("fixture_template")), "G01 calm template");
      check(Long.valueOf(5).equals(calmSteps.get(0).get("minutes")), "G01 calm duration");

      Map<String, Object> focus = data(propose(port, GOAL, List.of(GoalProposalAdapter.FOCUS_ID)).body());
      List<Map<String, Object>> focusSteps = objects(focus.get("steps"));
      check(focusSteps.size() == 2, "G01 focus two steps");
      check(source(focusSteps.get(0)).equals(GoalProposalAdapter.FOCUS_ID)
          && source(focusSteps.get(1)).equals(GoalProposalAdapter.FOCUS_ID), "G01 focus pins");
      check(C19GoalContext.TEMPLATE_FOCUS.equals(context(focus).get("fixture_template")), "G01 focus template");
      check(Long.valueOf(10).equals(focusSteps.get(0).get("minutes")), "G01 focus duration");
      check(!calmSteps.get(0).get("step_id").equals(focusSteps.get(0).get("step_id"))
          || !source(calmSteps.get(0)).equals(source(focusSteps.get(0))), "G01 distinct outlines");

      HttpResponse<String> empty = propose(port, GOAL, List.of());
      check(empty.statusCode() == 422 && !empty.body().contains("\"data\""), "G01 empty selection");
      HttpResponse<String> blank = propose(port, "  ", List.of(GoalProposalAdapter.CALM_ID));
      check(blank.statusCode() == 422, "G01 blank goal");

      List<Map<String, Object>> steps = objects(calm.get("steps"));
      Map<String, Object> plan = timePlan(20, steps);
      Map<String, Object> refs = materialRefs(List.of(materialStep(steps.get(0), "Synthetic calm clip", YT)));
      Map<String, Object> ctx = goalContext(GOAL, List.of(GoalProposalAdapter.CALM_ID));
      HttpResponse<String> saved = save(port, "g01-save", "Goal draft", steps, plan, refs, ctx, null, null);
      check(saved.statusCode() == 201, "G02 save " + saved.body());
      Map<String, Object> created = data(saved.body());
      String draftId = JsonMini.text(created.get("draft_id"));
      long revision = JsonMini.integer(created.get("revision"));
      String digest = JsonMini.text(created.get("digest"));
      check(GOAL.equals(created.get("learning_goal")), "G02 stored goal");
      check(C19GoalContext.TEMPLATE_CALM.equals(context(created).get("fixture_template")), "G02 stored template");
      check(C19GoalContext.CLASSIFICATION.equals(created.get("coverage_state")), "G02 classification");
      check(created.get("review_receipt") == null, "G02 no receipt");

      HttpResponse<String> reviewed = request(port, "POST", drafts(TENANT) + "/" + draftId + "/local-review",
          "coach-a", "g02-review", JsonMini.write(Map.of("draft_id", draftId, "expected_revision", revision)));
      check(reviewed.statusCode() == 201 && "ACCEPTED".equals(data(reviewed.body()).get("review_state")),
          "G02 review");
      check(digest.equals(data(reviewed.body()).get("digest")), "G02 review digest");

      Map<String, Object> editedCtx = goalContext(GOAL_EDIT, List.of(GoalProposalAdapter.CALM_ID));
      HttpResponse<String> edited = save(port, "g02-edit", "Goal draft", steps, plan, refs, editedCtx,
          draftId, revision);
      check(edited.statusCode() == 201, "G02 goal-only edit");
      Map<String, Object> afterEdit = data(edited.body());
      check(JsonMini.integer(afterEdit.get("revision")) == revision + 1, "G02 revision bump");
      check("INEFFECTIVE".equals(afterEdit.get("review_state")), "G02 review invalidated");
      check(afterEdit.get("review_receipt") == null, "G02 no inherited receipt");
      check(!digest.equals(afterEdit.get("digest")), "G02 digest changed");
      check(GOAL_EDIT.equals(afterEdit.get("learning_goal")), "G02 edited goal");
      check("Synthetic calm clip".equals(objects(afterEdit.get("steps")).get(0).get("material_title")),
          "G02 material kept");

      HttpResponse<String> preview = request(port, "GET",
          drafts(TENANT) + "/" + draftId + "/client-preview?expected_revision=" + afterEdit.get("revision"),
          "coach-a", null, null);
      check(preview.statusCode() == 200, "G03 preview");
      Map<String, Object> previewData = data(preview.body());
      check(GOAL_EDIT.equals(previewData.get("learning_goal")), "G03 preview goal");
      check(C19GoalContext.GAP.equals(previewData.get("coverage_label")), "G03 preview label");
      check(previewData.get("url") == null, "G03 no material url");
      check(!preview.body().toLowerCase().contains("clinical effectiveness"), "G03 no clinical claim");

      HttpResponse<String> reused = request(port, "POST", drafts(TENANT) + "/" + draftId + "/reuse",
          "coach-a", "g03-reuse", JsonMini.write(Map.of("expected_revision", afterEdit.get("revision"),
              "title", "Reused goal draft")));
      check(reused.statusCode() == 201, "G03 reuse");
      Map<String, Object> copy = data(reused.body());
      check(!draftId.equals(copy.get("draft_id")), "G03 independent id");
      check(GOAL_EDIT.equals(copy.get("learning_goal")), "G03 reuse goal");
      check(copy.get("review_receipt") == null, "G03 reuse no receipt");
      check("NONE".equals(copy.get("review_state")) || "INEFFECTIVE".equals(copy.get("review_state"))
          || copy.get("review_receipt") == null, "G03 copy unmarked");

      server.stop();
      server = JourneyHttpServer.start(journal, tokens, consent);
      port = server.port();
      HttpResponse<String> restarted = request(port, "GET", drafts(TENANT) + "/" + draftId, "coach-a", null, null);
      check(sameObservedSnapshot(data(restarted.body()), afterEdit), "G03 restart");
      check(GOAL_EDIT.equals(data(restarted.body()).get("learning_goal")), "G03 restart goal");

      Map<String, Object> current = data(restarted.body());
      long currentRevision = JsonMini.integer(current.get("revision"));
      var currentReview = request(port, "POST", drafts(TENANT) + "/" + draftId + "/local-review",
          "coach-a", "g04-selection-review", JsonMini.write(Map.of("draft_id", draftId,
              "expected_revision", currentRevision)));
      check(currentReview.statusCode() == 201
          && "ACCEPTED".equals(data(currentReview.body()).get("review_state")), "G04 selection review current");
      var selectionEdit = save(port, "g04-selection-edit", "Goal draft", steps, plan, refs,
          goalContext(GOAL_EDIT, List.of(GoalProposalAdapter.CALM_ID, GoalProposalAdapter.FOCUS_ID)),
          draftId, currentRevision);
      check(selectionEdit.statusCode() == 201, "G04 selection-only edit");
      check("INEFFECTIVE".equals(data(selectionEdit.body()).get("review_state")), "G04 selection invalidates review");
      check(!current.get("digest").equals(data(selectionEdit.body()).get("digest")), "G04 selection changes digest");
      Map<String, Object> pre = data(selectionEdit.body());
      var expectedPreview = data(request(port, "GET", drafts(TENANT) + "/" + draftId
          + "/client-preview?expected_revision=" + pre.get("revision"), "coach-a", null, null).body());
      CyclicBarrier barrier = new CyclicBarrier(4);
      CountDownLatch done = new CountDownLatch(4);
      AtomicReference<Exception> failure = new AtomicReference<>();
      AtomicReference<HttpResponse<String>> editRef = new AtomicReference<>();
      AtomicReference<HttpResponse<String>> getRef = new AtomicReference<>();
      AtomicReference<HttpResponse<String>> previewRef = new AtomicReference<>();
      AtomicReference<HttpResponse<String>> reuseRef = new AtomicReference<>();
      long expected = JsonMini.integer(pre.get("revision"));
      int concPort = port;
      Map<String, Object> concurrentCtx = goalContext("Concurrent unassessed intent",
          List.of(GoalProposalAdapter.CALM_ID));
      pool.execute(() -> runBarrier(barrier, done, failure, () -> editRef.set(
          save(concPort, "g04-conc", "Goal draft", steps, plan, refs, concurrentCtx, draftId, expected))));
      pool.execute(() -> runBarrier(barrier, done, failure, () -> getRef.set(
          request(concPort, "GET", drafts(TENANT) + "/" + draftId, "coach-a", null, null))));
      pool.execute(() -> runBarrier(barrier, done, failure, () -> previewRef.set(
          request(concPort, "GET",
              drafts(TENANT) + "/" + draftId + "/client-preview?expected_revision=" + expected,
              "coach-a", null, null))));
      pool.execute(() -> runBarrier(barrier, done, failure, () -> reuseRef.set(
          request(concPort, "POST", drafts(TENANT) + "/" + draftId + "/reuse", "coach-a", "g04-reuse",
              JsonMini.write(Map.of("expected_revision", expected, "title", "Concurrent reuse"))))));
      check(done.await(12, TimeUnit.SECONDS), "G04 concurrent joined");
      check(failure.get() == null, "G04 concurrent " + failure.get());
      HttpResponse<String> concEdit = editRef.get();
      check(concEdit.statusCode() == 201, "G04 concurrent edit");
      Map<String, Object> post = data(concEdit.body());
      HttpResponse<String> got = getRef.get();
      check(got.statusCode() == 200, "G04 concurrent GET");
      Map<String, Object> gotData = data(got.body());
      check(sameObservedSnapshot(gotData, pre) || sameObservedSnapshot(gotData, post), "G04 GET is pre or post");
      HttpResponse<String> previewConc = previewRef.get();
      check(previewConc.statusCode() == 200 || previewConc.statusCode() == 409, "G04 concurrent preview");
      if (previewConc.statusCode() == 200) {
        check(data(previewConc.body()).get("revision").equals(pre.get("revision")), "G04 preview expected N");
        Map<String, Object> observed = data(previewConc.body());
        check(pre.get("learning_goal").equals(observed.get("learning_goal")), "G04 preview exact pre goal");
        check(expectedPreview.get("goal_context").equals(observed.get("goal_context")), "G04 preview exact pre context");
        check(expectedPreview.get("steps").equals(observed.get("steps")), "G04 preview exact pre steps/pins");
        check(expectedPreview.get("time_plan").equals(observed.get("time_plan")), "G04 preview exact pre timing");
        check(expectedPreview.get("material_refs").equals(observed.get("material_refs")), "G04 preview exact pre material");
      }
      HttpResponse<String> reuseConc = reuseRef.get();
      check(reuseConc.statusCode() == 201 || reuseConc.statusCode() == 409, "G04 concurrent reuse");
      if (reuseConc.statusCode() == 201) {
        Map<String, Object> observed = data(reuseConc.body());
        check(pre.get("learning_goal").equals(observed.get("learning_goal")), "G04 reuse exact pre goal");
        check(pre.get("goal_context").equals(observed.get("goal_context")), "G04 reuse exact pre context");
        check(pre.get("steps").equals(observed.get("steps")), "G04 reuse exact pre steps/pins");
        check(pre.get("time_plan").equals(observed.get("time_plan")), "G04 reuse exact pre timing");
        check(pre.get("material_refs").equals(observed.get("material_refs")), "G04 reuse exact pre material");
        check(data(reuseConc.body()).get("review_receipt") == null, "G04 reuse no receipt");
      }
    } finally {
      pool.shutdownNow();
      server.stop();
    }
  }

  private static void checkInvalidAndProtected(Map<String, Actor> tokens, Set<String> consent) throws Exception {
    Path journal = Files.createTempDirectory("arcava-c19-goal-g04").resolve("journal.ndjson");
    Files.writeString(journal, "");
    JourneyHttpServer server = JourneyHttpServer.start(journal, tokens, consent);
    try {
      int port = server.port();
      List<Map<String, Object>> steps = objects(data(propose(port, GOAL,
          List.of(GoalProposalAdapter.CALM_ID)).body()).get("steps"));
      Map<String, Object> plan = timePlan(20, steps);
      Map<String, Object> refs = materialRefs(List.of(materialStep(steps.get(0), "Synthetic calm clip", YT)));
      Map<String, Object> ctx = goalContext(GOAL, List.of(GoalProposalAdapter.CALM_ID));
      HttpResponse<String> saved = save(port, "g04-ok", "Goal protected", steps, plan, refs, ctx, null, null);
      check(saved.statusCode() == 201, "G04 create");
      String draftId = JsonMini.text(data(saved.body()).get("draft_id"));
      long revision = JsonMini.integer(data(saved.body()).get("revision"));
      Map<String, Object> original = data(saved.body());
      byte[] before = Files.readAllBytes(journal);

      denyPropose(port, journal, "", List.of(GoalProposalAdapter.CALM_ID), "empty goal");
      denyPropose(port, journal, GOAL, List.of(), "no source");
      denyPropose(port, journal, GOAL, List.of(GoalProposalAdapter.CALM_ID, GoalProposalAdapter.CALM_ID),
          "duplicate");
      denyPropose(port, journal, GOAL, List.of(GoalProposalAdapter.FOCUS_ID, GoalProposalAdapter.CALM_ID),
          "order");
      denyPropose(port, journal, GOAL, List.of("unknown.source"), "foreign");
      denyPropose(port, journal, GOAL, List.of(GoalProposalAdapter.CALM_ID, GoalProposalAdapter.WITHDRAWN_ID),
          "withdrawn");
      denyPropose(port, journal, GOAL, List.of(GoalProposalAdapter.CALM_ID, GoalProposalAdapter.REVOKED_ID),
          "revoked");
      denyPropose(port, journal, GOAL, List.of(GoalProposalAdapter.CALM_ID, GoalProposalAdapter.PERSONAL_ID),
          "personal");

      Map<String, Object> injected = new LinkedHashMap<>(ctx);
      injected.put("classification", "SEMANTICALLY_SUPPORTED");
      deny(port, journal, "g04-class", "Goal protected", steps, plan, refs, injected, draftId, revision,
          "coverage injection");
      Map<String, Object> authority = new LinkedHashMap<>(ctx);
      authority.put("authority", "KDB");
      deny(port, journal, "g04-auth", "Goal protected", steps, plan, refs, authority, draftId, revision,
          "authority");
      Map<String, Object> focusOnly = goalContext(GOAL, List.of(GoalProposalAdapter.FOCUS_ID));
      deny(port, journal, "g04-pin", "Goal protected", steps, plan, refs, focusOnly, draftId, revision,
          "pin not in selection");

      denyPatch(port, journal, draftId, updateBody(revision), "generic PATCH");
      denyPatch(port, journal, draftId, patchBody(revision, "Goal protected", steps, List.of(
          Map.of("c19_goal_context", ctx))), "generic envelope inject");

      HttpResponse<String> omitted = save(port, "g05-omit", "Goal protected", steps, plan, refs, null,
          draftId, revision);
      check(omitted.statusCode() == 422 && !omitted.body().contains("\"data\""), "G05 typed omit");
      check(Arrays.equals(before, Files.readAllBytes(journal)), "G05 omit no write");

      String nulled = typedBody(steps, "Goal protected", draftId, revision, plan, refs, null)
          .replace("\"title\":\"Goal protected\"",
              "\"title\":\"Goal protected\",\"goal_context\":null");
      HttpResponse<String> nullCtx = request(port, "POST", COMMIT, "coach-a", "g05-null", nulled);
      check(nullCtx.statusCode() == 422, "G05 typed null");
      check(Arrays.equals(before, Files.readAllBytes(journal)), "G05 null no write");

      HttpResponse<String> peer = request(port, "GET", drafts(TENANT) + "/" + draftId, "coach-peer", null, null);
      check(peer.statusCode() == 403 && !peer.body().contains("\"data\""), "G05 peer");
      HttpResponse<String> client = request(port, "GET", drafts(TENANT) + "/" + draftId, "client-a", null, null);
      check(client.statusCode() == 403, "G05 client");
      HttpResponse<String> foreignCoach = request(port, "GET", drafts(TENANT) + "/" + draftId, "coach-b", null, null);
      check(foreignCoach.statusCode() == 403, "G05 foreign tenant");

      HttpResponse<String> stale = save(port, "g05-stale", "Goal protected", steps, plan, refs, ctx,
          draftId, revision + 3);
      check(stale.statusCode() == 409, "G05 stale");

      HttpResponse<String> loaded = request(port, "GET", drafts(TENANT) + "/" + draftId, "coach-a", null, null);
      check(sameObservedSnapshot(data(loaded.body()), original), "G05 GET unchanged");
    } finally {
      server.stop();
    }
  }

  private static void checkLegacyAndPa05(Map<String, Actor> tokens, Set<String> consent) throws Exception {
    Path journal = Files.createTempDirectory("arcava-c19-goal-g06").resolve("journal.ndjson");
    JourneyHttpServer server = JourneyHttpServer.start(journal, tokens, consent);
    try {
      int port = server.port();
      List<Map<String, Object>> both = objects(data(propose(port, GOAL, List.of(
          GoalProposalAdapter.CALM_ID, GoalProposalAdapter.FOCUS_ID)).body()).get("steps"));
      both.remove(2);
      HttpResponse<String> v1 = save(port, "g06-v1", "Legacy no context", both, null, null, null, null, null);
      check(v1.statusCode() == 201 && data(v1.body()).get("goal_context") == null
          && data(v1.body()).get("learning_goal") == null, "G06 v1 unset");
      String v1Digest = JsonMini.text(data(v1.body()).get("digest"));
      String v1Id = JsonMini.text(data(v1.body()).get("draft_id"));
      long v1Rev = JsonMini.integer(data(v1.body()).get("revision"));
      HttpResponse<String> v1Review = request(port, "POST", drafts(TENANT) + "/" + v1Id + "/local-review",
          "coach-a", "g06-v1-review", JsonMini.write(Map.of("draft_id", v1Id, "expected_revision", v1Rev)));
      check(v1Review.statusCode() == 201 && v1Digest.equals(data(v1Review.body()).get("digest")), "G06 v1 receipt");

      HttpResponse<String> v2 = save(port, "g06-v2", "Timed no context", both, timePlan(15, both), null, null,
          null, null);
      check(v2.statusCode() == 201 && data(v2.body()).get("goal_context") == null
          && data(v2.body()).get("time_plan") != null, "G06 v2");
      String v2Digest = JsonMini.text(data(v2.body()).get("digest"));
      check(!v1Digest.equals(v2Digest), "G06 v2 differs from v1");

      Map<String, Object> refs = materialRefs(List.of(materialStep(both.get(0), "Synthetic calm clip", YT)));
      HttpResponse<String> v3 = save(port, "g06-v3", "Material no context", both, timePlan(15, both), refs, null,
          null, null);
      check(v3.statusCode() == 201 && data(v3.body()).get("goal_context") == null
          && data(v3.body()).get("material_refs") != null, "G06 v3");
      String v3Digest = JsonMini.text(data(v3.body()).get("digest"));
      String v3Id = JsonMini.text(data(v3.body()).get("draft_id"));
      long v3Rev = JsonMini.integer(data(v3.body()).get("revision"));
      HttpResponse<String> v3Review = request(port, "POST", drafts(TENANT) + "/" + v3Id + "/local-review",
          "coach-a", "g06-v3-review", JsonMini.write(Map.of("draft_id", v3Id, "expected_revision", v3Rev)));
      check(v3Review.statusCode() == 201 && v3Digest.equals(data(v3Review.body()).get("digest")), "G06 v3 receipt");

      HttpResponse<String> untimedPatch = request(port, "PATCH", drafts(TENANT) + "/" + v1Id,
          "coach-a", null, updateBody(v1Rev));
      check(untimedPatch.statusCode() == 200, "G06 untimed generic PATCH remains");

      HttpResponse<String> publish = request(port, "POST", drafts(TENANT) + "/" + v3Id + "/publish",
          "coach-a", "g06-publish", "{\"expected_draft_version\":" + v3Rev + "}");
      check(publish.statusCode() == 403 && publish.body().contains("FORBIDDEN")
          && !publish.body().contains("\"data\""), "G06 C19 publish denied");

      HttpResponse<String> pa05 = request(port, "POST", drafts(TENANT), "coach-a", "g06-pa05",
          "{\"title\":\"Synthetic resilience\"}");
      check(pa05.statusCode() == 201, "G06 PA05 create");
      String pa05Id = JsonMini.text(data(pa05.body()).get("draft_id"));
      HttpResponse<String> pa05Updated = request(port, "PATCH", drafts(TENANT) + "/" + pa05Id,
          "coach-a", null, updateBody(1));
      check(pa05Updated.statusCode() == 200, "G06 PA05 patch");
      HttpResponse<String> published = request(port, "POST", drafts(TENANT) + "/" + pa05Id + "/publish",
          "coach-a", "g06-pa05-pub", "{\"expected_draft_version\":2}");
      check(published.statusCode() == 201, "G06 PA05 publish");
      String versionId = JsonMini.text(data(published.body()).get("journey_version_id"));
      if (versionId.isBlank()) versionId = field(published.body(), "journey_version_id");
      HttpResponse<String> assigned = request(port, "POST",
          "/project-b/v1/tenants/" + TENANT + "/clients/" + JourneyPathTest.CLIENT_A + "/assignments",
          "coach-a", "g06-assign", "{\"journey_version_id\":\"" + versionId + "\"}");
      check(assigned.statusCode() == 201, "G06 PA05 assign " + assigned.body());
      String assignmentId = field(assigned.body(), "assignment_id");
      String mediaPath = "/project-b/v1/tenants/" + TENANT + "/clients/" + JourneyPathTest.CLIENT_A
          + "/assignments/" + assignmentId + "/versions/" + versionId
          + "/steps/" + JourneyPathTest.STEP + "/media-links";
      HttpResponse<String> attached = request(port, "POST", mediaPath, "coach-a", "g06-media",
          "{\"url\":" + JsonMini.quote(YT) + ",\"title\":" + JsonMini.quote("Synthetic test media") + "}");
      check(attached.statusCode() == 201, "G06 PA05 media " + attached.body());
    } finally {
      server.stop();
    }
  }

  private static void runBarrier(CyclicBarrier barrier, CountDownLatch done,
                                 AtomicReference<Exception> failure, Action action) {
    try {
      barrier.await(8, TimeUnit.SECONDS);
      action.run();
    } catch (Exception error) {
      failure.compareAndSet(null, error);
    } finally {
      done.countDown();
    }
  }

  private interface Action {
    void run() throws Exception;
  }

  private static boolean sameObservedSnapshot(Map<String, Object> left, Map<String, Object> right) {
    return String.valueOf(left.get("revision")).equals(String.valueOf(right.get("revision")))
        && String.valueOf(left.get("digest")).equals(String.valueOf(right.get("digest")))
        && String.valueOf(left.get("review_state")).equals(String.valueOf(right.get("review_state")))
        && String.valueOf(left.get("learning_goal")).equals(String.valueOf(right.get("learning_goal")))
        && String.valueOf(left.get("goal_context")).equals(String.valueOf(right.get("goal_context")));
  }

  private static void denyPropose(int port, Path journal, String goal, List<String> ids, String label)
      throws Exception {
    byte[] before = Files.readAllBytes(journal);
    HttpResponse<String> denied = propose(port, goal, ids);
    check(denied.statusCode() == 422 && !denied.body().contains("\"data\""),
        "G04 propose " + label + " " + denied.statusCode() + " " + denied.body());
    check(Arrays.equals(before, Files.readAllBytes(journal)), "G04 propose " + label + " no write");
  }

  private static void deny(int port, Path journal, String key, String title, List<Map<String, Object>> steps,
                           Map<String, Object> timePlan, Map<String, Object> material, Map<String, Object> context,
                           String draftId, Long revision, String label) throws Exception {
    byte[] before = Files.readAllBytes(journal);
    HttpResponse<String> denied = save(port, key, title, steps, timePlan, material, context, draftId, revision);
    check(denied.statusCode() == 422 && !denied.body().contains("\"data\""),
        "G04 " + label + " " + denied.statusCode() + " " + denied.body());
    check(Arrays.equals(before, Files.readAllBytes(journal)), "G04 " + label + " no write");
  }

  private static void denyPatch(int port, Path journal, String draftId, String body, String label)
      throws Exception {
    byte[] before = Files.readAllBytes(journal);
    HttpResponse<String> denied = request(port, "PATCH", drafts(TENANT) + "/" + draftId, "coach-a", null, body);
    check(denied.statusCode() == 422 && !denied.body().contains("\"data\""),
        "G04 " + label + " " + denied.statusCode() + " " + denied.body());
    check(Arrays.equals(before, Files.readAllBytes(journal)), "G04 " + label + " no write");
  }

  private static HttpResponse<String> propose(int port, String goal, List<String> ids) throws Exception {
    Map<String, Object> body = new LinkedHashMap<>();
    body.put("learning_goal", goal);
    body.put("candidate_ids", ids);
    return request(port, "POST", PROPOSALS, "coach-a", null, JsonMini.write(body));
  }

  private static HttpResponse<String> save(int port, String key, String title, List<Map<String, Object>> steps,
                                           Map<String, Object> timePlan, Map<String, Object> material,
                                           Map<String, Object> context, String draftId, Long revision)
      throws Exception {
    return request(port, "POST", COMMIT, "coach-a", key,
        typedBody(steps, title, draftId, revision, timePlan, material, context));
  }

  private static String typedBody(List<Map<String, Object>> steps, String title, String draftId, Long revision,
                                  Map<String, Object> timePlan, Map<String, Object> material,
                                  Map<String, Object> context) {
    Map<String, Object> body = new LinkedHashMap<>();
    body.put("learning_goal", GOAL);
    body.put("title", title);
    body.put("steps", steps);
    if (timePlan != null) body.put("time_plan", timePlan);
    if (material != null) body.put("material_refs", material);
    if (context != null) body.put("goal_context", context);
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

  private static Map<String, Object> timePlan(long budget, List<Map<String, Object>> steps) {
    Map<String, Object> json = new LinkedHashMap<>();
    json.put("schema", C19TimePlan.SCHEMA);
    json.put("budget_minutes", budget);
    List<Map<String, Object>> rows = new ArrayList<>();
    for (Map<String, Object> step : steps) {
      String candidate = nestedSource(step, "candidate_id");
      long minutes = GoalProposalAdapter.FOCUS_ID.equals(candidate)
          ? C19TimePlan.FOCUS_FIXTURE_MINUTES : C19TimePlan.CALM_FIXTURE_MINUTES;
      Map<String, Object> row = new LinkedHashMap<>();
      row.put("step_id", step.get("step_id"));
      row.put("provenance", C19TimePlan.FIXTURE);
      row.put("minutes", minutes);
      rows.add(row);
    }
    json.put("steps", rows);
    return json;
  }

  private static Map<String, Object> materialRefs(List<Map<String, Object>> steps) {
    Map<String, Object> json = new LinkedHashMap<>();
    json.put("schema", C19MaterialRefs.SCHEMA);
    json.put("steps", steps);
    return json;
  }

  private static Map<String, Object> materialStep(Map<String, Object> step, String title, String url) {
    Map<String, Object> row = new LinkedHashMap<>();
    row.put("step_id", step.get("step_id"));
    row.put("title", title);
    row.put("url", url);
    return row;
  }

  private static Map<String, Object> goalContext(String goal, List<String> ids) {
    Map<String, Object> json = new LinkedHashMap<>();
    json.put("schema", C19GoalContext.SCHEMA);
    json.put("learning_goal", goal);
    json.put("selected_candidate_ids", ids);
    return json;
  }

  @SuppressWarnings("unchecked")
  private static Map<String, Object> context(Map<String, Object> view) {
    return (Map<String, Object>) view.get("goal_context");
  }

  private static String source(Map<String, Object> step) {
    return nestedSource(step, "candidate_id");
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

  private static String field(String json, String name) {
    Object value = JsonMini.object(JsonMini.object(JsonMini.parse(json)).get("data")).get(name);
    return value == null ? "" : String.valueOf(value);
  }
}
