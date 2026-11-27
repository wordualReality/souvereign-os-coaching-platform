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
import com.projectb.api.domain.C19MaterialRefs;
import com.projectb.api.domain.C19TimePlan;
import com.projectb.api.domain.GoalProposalAdapter;
import com.projectb.api.domain.JourneyKernel.Actor;
import com.projectb.api.domain.JourneyKernel.Role;
import com.projectb.api.json.JsonMini;

/**
 * M01-M06 local C19 private coach material references.
 * Does not rerun accepted T01-T06, D1-D3, C4 or S01-S07.
 */
public final class JourneyCoachDraftMaterialLinkTest {
  private static final String TENANT = JourneyPathTest.TENANT_A;
  private static final String PEER = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
  private static final String GOAL = "Build a calm two-source practice";
  private static final String PROPOSALS = "/project-b/v1/tenants/" + TENANT + "/journeys/draft-proposals";
  private static final String COMMIT = PROPOSALS + "/commit";
  private static final String YT = "https://www.youtube.com/watch?v=arcavaLocal";
  private static final String SKOOL = "https://www.skool.com/arcava-synthetic-classroom";
  private static final String YT_TITLE = "Synthetic calm clip";
  private static final String SKOOL_TITLE = "Synthetic classroom";

  public static void main(String[] args) throws Exception {
    Map<String, Actor> tokens = Map.of(
        "coach-a", new Actor(TENANT, JourneyPathTest.COACH_A, Role.COACH),
        "coach-peer", new Actor(TENANT, PEER, Role.COACH),
        "coach-b", new Actor("22222222-2222-4222-8222-222222222222", JourneyPathTest.COACH_A, Role.COACH),
        "client-a", new Actor(TENANT, JourneyPathTest.CLIENT_A, Role.CLIENT));
    Set<String> consent = Set.of(TENANT + "|" + JourneyPathTest.CLIENT_A);
    checkPersistRestartPreviewReuse(tokens, consent);
    checkInvalidAndOmit(tokens, consent);
    checkLegacyAndPa05(tokens, consent);
    System.out.println("PASS JourneyCoachDraftMaterialLinkTest"
        + " m01_persist_two_hosts=true m02_review_preview=true m03_reuse_copy=true"
        + " m04_invalid_no_write=true m05_omit_and_remove=true m06_legacy_pa05=true"
        + " no_title_leak=true test_only=true");
  }

  private static void checkPersistRestartPreviewReuse(Map<String, Actor> tokens, Set<String> consent)
      throws Exception {
    Path journal = Files.createTempDirectory("arcava-c19-material-m01").resolve("journal.ndjson");
    JourneyHttpServer server = JourneyHttpServer.start(journal, tokens, consent);
    ExecutorService pool = Executors.newFixedThreadPool(4);
    try {
      int port = server.port();
      List<Map<String, Object>> steps = twoSteps(port);
      Map<String, Object> plan = timePlan(20, steps);
      Map<String, Object> refs = materialRefs(List.of(
          materialStep(steps.get(0), YT_TITLE, YT),
          materialStep(steps.get(1), SKOOL_TITLE, SKOOL)));
      HttpResponse<String> saved = save(port, "m01-save", "Material draft", steps, plan, refs, null, null);
      check(saved.statusCode() == 201, "M01 save " + saved.body());
      Map<String, Object> created = data(saved.body());
      String draftId = JsonMini.text(created.get("draft_id"));
      long revision = JsonMini.integer(created.get("revision"));
      String digest = JsonMini.text(created.get("digest"));
      checkMaterial(created, YT_TITLE, YT, SKOOL_TITLE, SKOOL, "M01 saved");
      check(Long.valueOf(20).equals(JsonMini.object(created.get("time_plan")).get("budget_minutes")),
          "M01 timing kept");
      check(created.get("material_refs") != null, "M01 material_refs present");
      check("PRIVATE COACH MATERIAL".equals(JsonMini.object(created.get("material_refs")).get("label")),
          "M01 label");
      check("SYNTHETIC TEST ONLY".equals(JsonMini.object(created.get("material_refs")).get("rights_state")),
          "M01 rights");
      check("NOT A KDB SOURCE".equals(JsonMini.object(created.get("material_refs")).get("kdb")), "M01 not kdb");

      HttpResponse<String> replayedCreate = save(port, "m01-save", "Material draft", steps, timePlan(99, steps),
          materialRefs(List.of(materialStep(steps.get(0), "Ignored", YT))), null, null);
      check(replayedCreate.statusCode() == 201, "M01 create-key replay");
      check(sameObservedSnapshot(data(replayedCreate.body()), created), "M01 replay persisted current");

      HttpResponse<String> reviewed = request(port, "POST", drafts(TENANT) + "/" + draftId + "/local-review",
          "coach-a", "m01-review", JsonMini.write(Map.of("draft_id", draftId, "expected_revision", revision)));
      check(reviewed.statusCode() == 201, "M01 review");
      check("ACCEPTED".equals(data(reviewed.body()).get("review_state")), "M01 accepted");
      check(digest.equals(data(reviewed.body()).get("digest")), "M01 review digest");

      Map<String, Object> editedRefs = materialRefs(List.of(
          materialStep(steps.get(0), "Edited calm clip", YT),
          materialStep(steps.get(1), SKOOL_TITLE, SKOOL)));
      HttpResponse<String> edited = save(port, "m01-edit", "Material draft", steps, plan, editedRefs,
          draftId, revision);
      check(edited.statusCode() == 201, "M02 material-only edit");
      Map<String, Object> afterEdit = data(edited.body());
      check(JsonMini.integer(afterEdit.get("revision")) == revision + 1, "M02 revision bump");
      check("INEFFECTIVE".equals(afterEdit.get("review_state")), "M02 review invalidated");
      check(afterEdit.get("review_receipt") == null, "M02 no inherited receipt");
      check(!digest.equals(afterEdit.get("digest")), "M02 digest changed");
      check("Edited calm clip".equals(objects(afterEdit.get("steps")).get(0).get("material_title")),
          "M02 edited title");
      check(Long.valueOf(20).equals(JsonMini.object(afterEdit.get("time_plan")).get("budget_minutes")),
          "M02 timing unchanged");

      HttpResponse<String> preview = request(port, "GET",
          drafts(TENANT) + "/" + draftId + "/client-preview?expected_revision="
              + afterEdit.get("revision"),
          "coach-a", null, null);
      check(preview.statusCode() == 200, "M02 preview " + preview.body());
      Map<String, Object> previewData = data(preview.body());
      check(Boolean.TRUE.equals(previewData.get("preview_only")), "M02 preview_only");
      Map<String, Object> previewStep = objects(previewData.get("steps")).get(0);
      check("Edited calm clip".equals(previewStep.get("material_title")), "M02 preview title");
      check("www.youtube.com".equals(previewStep.get("material_host")), "M02 preview host");
      check(previewStep.get("material_url") == null, "M02 preview has no url");
      check(!preview.body().contains(YT), "M02 preview body has no youtube url");
      check("PRIVATE COACH MATERIAL".equals(previewStep.get("material_label")), "M02 preview label");
      Map<String, Object> previewRefs = JsonMini.object(previewData.get("material_refs"));
      check(previewRefs.get("url") == null, "M02 preview envelope no url");
      check("www.youtube.com".equals(objects(previewRefs.get("steps")).get(0).get("host")),
          "M02 preview envelope host");

      HttpResponse<String> newReview = request(port, "POST", drafts(TENANT) + "/" + draftId + "/local-review",
          "coach-a", "m02-review", JsonMini.write(Map.of(
              "draft_id", draftId, "expected_revision", afterEdit.get("revision"))));
      check(newReview.statusCode() == 201, "M02 new review");
      check("ACCEPTED".equals(data(newReview.body()).get("review_state")), "M02 re-accepted");
      String sourceDigest = JsonMini.text(data(newReview.body()).get("digest"));

      HttpResponse<String> reused = request(port, "POST", drafts(TENANT) + "/" + draftId + "/reuse",
          "coach-a", "m03-copy", JsonMini.write(Map.of(
              "expected_revision", data(newReview.body()).get("revision"),
              "title", "Material copy")));
      check(reused.statusCode() == 201, "M03 reuse");
      Map<String, Object> copy = data(reused.body());
      check(!draftId.equals(copy.get("draft_id")), "M03 independent draft");
      check("NONE".equals(copy.get("review_state")), "M03 no inherited review");
      check(copy.get("review_receipt") == null, "M03 no inherited receipt");
      checkMaterial(copy, "Edited calm clip", YT, SKOOL_TITLE, SKOOL, "M03 copy");
      check(Long.valueOf(20).equals(JsonMini.object(copy.get("time_plan")).get("budget_minutes")),
          "M03 copy timing");
      check(!sourceDigest.equals(copy.get("digest")), "M03 copy digest independent");

      HttpResponse<String> original = request(port, "GET", drafts(TENANT) + "/" + draftId, "coach-a", null, null);
      check("ACCEPTED".equals(data(original.body()).get("review_state")), "M03 original still accepted");
      check(sourceDigest.equals(data(original.body()).get("digest")), "M03 original digest");

      server.stop();
      server = JourneyHttpServer.start(journal, tokens, consent);
      port = server.port();
      HttpResponse<String> restarted = request(port, "GET", drafts(TENANT) + "/" + draftId, "coach-a", null, null);
      check(sameObservedSnapshot(data(restarted.body()), data(original.body())), "M01 restart");
      checkMaterial(data(restarted.body()), "Edited calm clip", YT, SKOOL_TITLE, SKOOL, "M01 restart material");

      CyclicBarrier barrier = new CyclicBarrier(4);
      CountDownLatch done = new CountDownLatch(4);
      AtomicReference<Exception> failure = new AtomicReference<>();
      AtomicReference<HttpResponse<String>> saveRef = new AtomicReference<>();
      AtomicReference<HttpResponse<String>> getRef = new AtomicReference<>();
      AtomicReference<HttpResponse<String>> previewRef = new AtomicReference<>();
      AtomicReference<HttpResponse<String>> reuseRef = new AtomicReference<>();
      Map<String, Object> current = data(restarted.body());
      String liveId = JsonMini.text(current.get("draft_id"));
      long liveRev = JsonMini.integer(current.get("revision"));
      int concPort = port;
      Map<String, Object> nextRefs = materialRefs(List.of(
          materialStep(steps.get(0), "Concurrent clip", YT),
          materialStep(steps.get(1), SKOOL_TITLE, SKOOL)));
      pool.execute(() -> runBarrier(barrier, done, failure, () -> saveRef.set(
          save(concPort, "m04-conc", "Material draft", steps, plan, nextRefs, liveId, liveRev))));
      pool.execute(() -> runBarrier(barrier, done, failure, () -> getRef.set(
          request(concPort, "GET", drafts(TENANT) + "/" + liveId, "coach-a", null, null))));
      pool.execute(() -> runBarrier(barrier, done, failure, () -> previewRef.set(
          request(concPort, "GET", drafts(TENANT) + "/" + liveId + "/client-preview?expected_revision=" + liveRev,
              "coach-a", null, null))));
      pool.execute(() -> runBarrier(barrier, done, failure, () -> reuseRef.set(
          request(concPort, "POST", drafts(TENANT) + "/" + liveId + "/reuse", "coach-a", "m04-conc-copy",
              JsonMini.write(Map.of("expected_revision", liveRev, "title", "Concurrent copy"))))));
      check(done.await(12, TimeUnit.SECONDS), "M04 concurrent joined");
      check(failure.get() == null, "M04 concurrent error " + failure.get());
      Map<String, Object> pre = current;
      HttpResponse<String> savedConc = saveRef.get();
      check(savedConc.statusCode() == 201 || savedConc.statusCode() == 409, "M04 concurrent save");
      Map<String, Object> post = savedConc.statusCode() == 201 ? data(savedConc.body()) : pre;
      HttpResponse<String> got = getRef.get();
      check(got.statusCode() == 200, "M04 concurrent GET");
      Map<String, Object> gotData = data(got.body());
      check(sameObservedSnapshot(gotData, pre) || sameObservedSnapshot(gotData, post),
          "M04 GET is pre or post");
      HttpResponse<String> previewConc = previewRef.get();
      check(previewConc.statusCode() == 200 || previewConc.statusCode() == 409, "M04 concurrent preview");
      if (previewConc.statusCode() == 200) {
        Map<String, Object> pData = data(previewConc.body());
        check(pData.get("revision").equals(pre.get("revision")), "M04 preview expected N");
        check("Edited calm clip".equals(objects(pData.get("steps")).get(0).get("material_title"))
            || "Concurrent clip".equals(objects(pData.get("steps")).get(0).get("material_title")),
            "M04 preview title coherent");
      }
      HttpResponse<String> reuseConc = reuseRef.get();
      check(reuseConc.statusCode() == 201 || reuseConc.statusCode() == 409, "M04 concurrent reuse");
      if (reuseConc.statusCode() == 201) {
        Map<String, Object> copyData = data(reuseConc.body());
        String copiedTitle = String.valueOf(objects(copyData.get("steps")).get(0).get("material_title"));
        check("Edited calm clip".equals(copiedTitle) || "Concurrent clip".equals(copiedTitle),
            "M04 reuse copies one snapshot");
        check(copyData.get("review_receipt") == null, "M04 reuse no receipt");
      }
    } finally {
      pool.shutdownNow();
      server.stop();
    }
  }

  private static void checkInvalidAndOmit(Map<String, Actor> tokens, Set<String> consent) throws Exception {
    Path journal = Files.createTempDirectory("arcava-c19-material-m04").resolve("journal.ndjson");
    Files.writeString(journal, "");
    JourneyHttpServer server = JourneyHttpServer.start(journal, tokens, consent);
    try {
      int port = server.port();
      List<Map<String, Object>> steps = twoSteps(port);
      Map<String, Object> plan = timePlan(20, steps);
      Map<String, Object> refs = materialRefs(List.of(
          materialStep(steps.get(0), YT_TITLE, YT),
          materialStep(steps.get(1), SKOOL_TITLE, SKOOL)));
      HttpResponse<String> saved = save(port, "m04-ok", "Material protected", steps, plan, refs, null, null);
      check(saved.statusCode() == 201, "M04 create");
      String draftId = JsonMini.text(data(saved.body()).get("draft_id"));
      long revision = JsonMini.integer(data(saved.body()).get("revision"));
      Map<String, Object> original = data(saved.body());
      byte[] before = Files.readAllBytes(journal);

      deny(port, journal, "m04-http", "Material protected", steps, plan,
          materialRefs(List.of(materialStep(steps.get(0), YT_TITLE, "http://www.youtube.com/watch?v=x"),
              materialStep(steps.get(1), SKOOL_TITLE, SKOOL))),
          draftId, revision, "scheme");
      deny(port, journal, "m04-cred", "Material protected", steps, plan,
          materialRefs(List.of(materialStep(steps.get(0), YT_TITLE,
              "https://user:pass@www.youtube.com/watch?v=arcavaLocal"),
              materialStep(steps.get(1), SKOOL_TITLE, SKOOL))),
          draftId, revision, "credential");
      deny(port, journal, "m04-port", "Material protected", steps, plan,
          materialRefs(List.of(materialStep(steps.get(0), YT_TITLE,
              "https://www.youtube.com:8080/watch?v=arcavaLocal"),
              materialStep(steps.get(1), SKOOL_TITLE, SKOOL))),
          draftId, revision, "port");
      deny(port, journal, "m04-host", "Material protected", steps, plan,
          materialRefs(List.of(materialStep(steps.get(0), YT_TITLE, "https://vimeo.com/123"),
              materialStep(steps.get(1), SKOOL_TITLE, SKOOL))),
          draftId, revision, "host");
      deny(port, journal, "m04-sub", "Material protected", steps, plan,
          materialRefs(List.of(materialStep(steps.get(0), YT_TITLE,
              "https://www.youtube.com.evil.com/watch?v=x"),
              materialStep(steps.get(1), SKOOL_TITLE, SKOOL))),
          draftId, revision, "deceptive host");
      Map<String, Object> blankTitle = materialRefs(List.of(
          materialStep(steps.get(0), "   ", YT),
          materialStep(steps.get(1), SKOOL_TITLE, SKOOL)));
      deny(port, journal, "m04-title", "Material protected", steps, plan, blankTitle, draftId, revision, "title");
      Map<String, Object> duplicate = materialRefs(List.of(
          materialStep(steps.get(0), YT_TITLE, YT),
          materialStep(steps.get(0), YT_TITLE, YT)));
      deny(port, journal, "m04-dup", "Material protected", steps, plan, duplicate, draftId, revision, "duplicate");
      Map<String, Object> foreign = materialRefs(List.of(
          materialStep(steps.get(0), YT_TITLE, YT),
          Map.of("step_id", UUID.randomUUID().toString(), "title", SKOOL_TITLE, "url", SKOOL)));
      deny(port, journal, "m04-foreign", "Material protected", steps, plan, foreign, draftId, revision, "foreign");
      Map<String, Object> rights = new LinkedHashMap<>(refs);
      rights.put("rights_granted", true);
      deny(port, journal, "m04-rights", "Material protected", steps, plan, rights, draftId, revision, "rights");

      denyPatch(port, journal, draftId, updateBody(revision), "generic PA05 PATCH");
      denyPatch(port, journal, draftId, patchBody(revision, "Material protected", steps, List.of(
          Map.of("c19_material_refs", refs))), "generic envelope inject");

      HttpResponse<String> omitted = save(port, "m05-omit", "Material protected", steps, plan, null,
          draftId, revision);
      check(omitted.statusCode() == 422 && !omitted.body().contains("\"data\""), "M05 typed omit");
      check(Arrays.equals(before, Files.readAllBytes(journal)), "M05 omit no write");

      String nulled = typedBody(steps, "Material protected", draftId, revision, plan, null)
          .replace("\"title\":\"Material protected\"",
              "\"title\":\"Material protected\",\"material_refs\":null");
      HttpResponse<String> nullRefs = request(port, "POST", COMMIT, "coach-a", "m05-null", nulled);
      check(nullRefs.statusCode() == 422, "M05 typed null");
      check(Arrays.equals(before, Files.readAllBytes(journal)), "M05 null no write");

      Map<String, Object> oneLeft = materialRefs(List.of(materialStep(steps.get(1), SKOOL_TITLE, SKOOL)));
      HttpResponse<String> removed = save(port, "m05-remove", "Material protected", steps, plan, oneLeft,
          draftId, revision);
      check(removed.statusCode() == 201, "M05 explicit remove one");
      Map<String, Object> afterRemove = data(removed.body());
      check(objects(afterRemove.get("steps")).get(0).get("material_url") == null, "M05 first dropped");
      check(SKOOL.equals(objects(afterRemove.get("steps")).get(1).get("material_url")), "M05 second kept");
      long removedRev = JsonMini.integer(afterRemove.get("revision"));

      HttpResponse<String> cleared = save(port, "m05-clear", "Material protected", steps, plan,
          materialRefs(List.of()), draftId, removedRev);
      check(cleared.statusCode() == 201, "M05 explicit clear all");
      check(data(cleared.body()).get("material_refs") == null, "M05 no remaining refs");
      check(objects(data(cleared.body()).get("steps")).get(0).get("material_url") == null, "M05 steps cleared");

      HttpResponse<String> peer = request(port, "GET", drafts(TENANT) + "/" + draftId, "coach-peer", null, null);
      check(peer.statusCode() == 403 && !peer.body().contains("\"data\""), "M05 peer");
      HttpResponse<String> client = request(port, "GET", drafts(TENANT) + "/" + draftId, "client-a", null, null);
      check(client.statusCode() == 403, "M05 client");
      HttpResponse<String> foreignCoach = request(port, "GET", drafts(TENANT) + "/" + draftId, "coach-b", null, null);
      check(foreignCoach.statusCode() == 403, "M05 foreign tenant");

      long clearedRev = JsonMini.integer(data(cleared.body()).get("revision"));
      HttpResponse<String> stale = save(port, "m05-stale", "Material protected", steps, plan, refs,
          draftId, clearedRev + 3);
      check(stale.statusCode() == 409, "M05 stale");

      HttpResponse<String> loaded = request(port, "GET", drafts(TENANT) + "/" + draftId, "coach-a", null, null);
      check(data(loaded.body()).get("material_refs") == null, "M05 GET still cleared");
      check(Long.valueOf(20).equals(JsonMini.object(data(loaded.body()).get("time_plan")).get("budget_minutes")),
          "M05 timing survives material clear");
    } finally {
      server.stop();
    }
  }

  private static void checkLegacyAndPa05(Map<String, Actor> tokens, Set<String> consent) throws Exception {
    Path journal = Files.createTempDirectory("arcava-c19-material-m06").resolve("journal.ndjson");
    JourneyHttpServer server = JourneyHttpServer.start(journal, tokens, consent);
    try {
      int port = server.port();
      List<Map<String, Object>> steps = twoSteps(port);
      HttpResponse<String> v1 = save(port, "m06-v1", "Legacy no material", steps, null, null, null, null);
      check(v1.statusCode() == 201 && data(v1.body()).get("material_refs") == null
          && data(v1.body()).get("time_plan") == null, "M06 v1");
      String v1Digest = JsonMini.text(data(v1.body()).get("digest"));
      String v1Id = JsonMini.text(data(v1.body()).get("draft_id"));
      long v1Rev = JsonMini.integer(data(v1.body()).get("revision"));
      HttpResponse<String> v1Review = request(port, "POST", drafts(TENANT) + "/" + v1Id + "/local-review",
          "coach-a", "m06-v1-review", JsonMini.write(Map.of("draft_id", v1Id, "expected_revision", v1Rev)));
      check(v1Review.statusCode() == 201 && v1Digest.equals(data(v1Review.body()).get("digest")), "M06 v1 receipt");

      HttpResponse<String> v2 = save(port, "m06-v2", "Timed no material", steps, timePlan(15, steps), null, null, null);
      check(v2.statusCode() == 201 && data(v2.body()).get("material_refs") == null
          && data(v2.body()).get("time_plan") != null, "M06 v2");
      String v2Digest = JsonMini.text(data(v2.body()).get("digest"));
      check(!v1Digest.equals(v2Digest), "M06 v2 differs from v1");
      String v2Id = JsonMini.text(data(v2.body()).get("draft_id"));
      long v2Rev = JsonMini.integer(data(v2.body()).get("revision"));
      HttpResponse<String> v2Review = request(port, "POST", drafts(TENANT) + "/" + v2Id + "/local-review",
          "coach-a", "m06-v2-review", JsonMini.write(Map.of("draft_id", v2Id, "expected_revision", v2Rev)));
      check(v2Review.statusCode() == 201 && v2Digest.equals(data(v2Review.body()).get("digest")), "M06 v2 receipt");

      HttpResponse<String> untimedPatch = request(port, "PATCH", drafts(TENANT) + "/" + v1Id,
          "coach-a", null, updateBody(v1Rev));
      check(untimedPatch.statusCode() == 200, "M06 untimed generic PATCH remains");

      HttpResponse<String> publish = request(port, "POST", drafts(TENANT) + "/" + v2Id + "/publish",
          "coach-a", "m06-publish", "{\"expected_draft_version\":" + v2Rev + "}");
      check(publish.statusCode() == 403 && publish.body().contains("FORBIDDEN")
          && !publish.body().contains("\"data\""), "M06 C19 publish denied");

      HttpResponse<String> pa05 = request(port, "POST", drafts(TENANT), "coach-a", "m06-pa05",
          "{\"title\":\"Synthetic resilience\"}");
      check(pa05.statusCode() == 201, "M06 PA05 create");
      String pa05Id = JsonMini.text(data(pa05.body()).get("draft_id"));
      HttpResponse<String> pa05Updated = request(port, "PATCH", drafts(TENANT) + "/" + pa05Id,
          "coach-a", null, updateBody(1));
      check(pa05Updated.statusCode() == 200, "M06 PA05 patch");
      HttpResponse<String> published = request(port, "POST", drafts(TENANT) + "/" + pa05Id + "/publish",
          "coach-a", "m06-pa05-pub", "{\"expected_draft_version\":2}");
      check(published.statusCode() == 201, "M06 PA05 publish");
      String versionId = JsonMini.text(data(published.body()).get("journey_version_id"));
      if (versionId.isBlank()) versionId = field(published.body(), "journey_version_id");
      HttpResponse<String> assigned = request(port, "POST",
          "/project-b/v1/tenants/" + TENANT + "/clients/" + JourneyPathTest.CLIENT_A + "/assignments",
          "coach-a", "m06-assign", "{\"journey_version_id\":\"" + versionId + "\"}");
      check(assigned.statusCode() == 201, "M06 PA05 assign " + assigned.body());
      String assignmentId = field(assigned.body(), "assignment_id");
      String mediaPath = "/project-b/v1/tenants/" + TENANT + "/clients/" + JourneyPathTest.CLIENT_A
          + "/assignments/" + assignmentId + "/versions/" + versionId
          + "/steps/" + JourneyPathTest.STEP + "/media-links";
      HttpResponse<String> attached = request(port, "POST", mediaPath, "coach-a", "m06-media",
          "{\"url\":" + JsonMini.quote(YT) + ",\"title\":" + JsonMini.quote("Synthetic test media") + "}");
      check(attached.statusCode() == 201, "M06 PA05 media " + attached.body());
      Map<String, Object> link = JsonMini.object(JsonMini.object(
          JsonMini.object(JsonMini.parse(attached.body())).get("data")).get("media_link"));
      check(YT.equals(link.get("url")) && "ACTIVE".equals(link.get("visibility")), "M06 PA05 media fields");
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

  private static void checkMaterial(Map<String, Object> view, String title0, String url0,
                                    String title1, String url1, String label) {
    List<Map<String, Object>> steps = objects(view.get("steps"));
    check(title0.equals(steps.get(0).get("material_title")) && url0.equals(steps.get(0).get("material_url")),
        label + " step0");
    check(title1.equals(steps.get(1).get("material_title")) && url1.equals(steps.get(1).get("material_url")),
        label + " step1");
    check("www.youtube.com".equals(steps.get(0).get("material_host")), label + " host0");
    check("www.skool.com".equals(steps.get(1).get("material_host")), label + " host1");
    check(C19MaterialRefs.LABEL.equals(steps.get(0).get("material_label")), label + " label");
  }

  private static boolean sameObservedSnapshot(Map<String, Object> left, Map<String, Object> right) {
    return String.valueOf(left.get("revision")).equals(String.valueOf(right.get("revision")))
        && String.valueOf(left.get("digest")).equals(String.valueOf(right.get("digest")))
        && String.valueOf(left.get("review_state")).equals(String.valueOf(right.get("review_state")))
        && materialFingerprint(left).equals(materialFingerprint(right))
        && String.valueOf(left.get("time_plan")).equals(String.valueOf(right.get("time_plan")));
  }

  private static String materialFingerprint(Map<String, Object> view) {
    List<String> rows = new ArrayList<>();
    for (Map<String, Object> step : objects(view.get("steps"))) {
      rows.add(JsonMini.text(step.get("step_id")) + "|" + String.valueOf(step.get("material_title"))
          + "|" + String.valueOf(step.get("material_url")));
    }
    return rows.toString();
  }

  private static void deny(int port, Path journal, String key, String title, List<Map<String, Object>> steps,
                           Map<String, Object> timePlan, Map<String, Object> material, String draftId,
                           Long revision, String label) throws Exception {
    byte[] before = Files.readAllBytes(journal);
    HttpResponse<String> denied = save(port, key, title, steps, timePlan, material, draftId, revision);
    check(denied.statusCode() == 422 && !denied.body().contains("\"data\"")
          && !denied.body().contains(GoalProposalAdapter.CALM_HASH),
        "M04 " + label + " " + denied.statusCode() + " " + denied.body());
    check(Arrays.equals(before, Files.readAllBytes(journal)), "M04 " + label + " no write");
  }

  private static void denyPatch(int port, Path journal, String draftId, String body, String label)
      throws Exception {
    byte[] before = Files.readAllBytes(journal);
    HttpResponse<String> denied = request(port, "PATCH", drafts(TENANT) + "/" + draftId, "coach-a", null, body);
    check(denied.statusCode() == 422 && !denied.body().contains("\"data\""),
        "M04 " + label + " " + denied.statusCode() + " " + denied.body());
    check(Arrays.equals(before, Files.readAllBytes(journal)), "M04 " + label + " no write");
  }

  private static List<Map<String, Object>> twoSteps(int port) throws Exception {
    HttpResponse<String> preview = request(port, "POST", PROPOSALS, "coach-a", null, proposeBody());
    List<Map<String, Object>> steps = objects(data(preview.body()).get("steps"));
    steps.remove(2);
    return steps;
  }

  private static HttpResponse<String> save(int port, String key, String title, List<Map<String, Object>> steps,
                                           Map<String, Object> timePlan, Map<String, Object> material,
                                           String draftId, Long revision) throws Exception {
    return request(port, "POST", COMMIT, "coach-a", key,
        typedBody(steps, title, draftId, revision, timePlan, material));
  }

  private static String typedBody(List<Map<String, Object>> steps, String title, String draftId, Long revision,
                                  Map<String, Object> timePlan, Map<String, Object> material) {
    Map<String, Object> body = new LinkedHashMap<>();
    body.put("learning_goal", GOAL);
    body.put("title", title);
    body.put("steps", steps);
    if (timePlan != null) body.put("time_plan", timePlan);
    if (material != null) body.put("material_refs", material);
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

  private static String field(String json, String name) {
    Object value = JsonMini.object(JsonMini.object(JsonMini.parse(json)).get("data")).get(name);
    return value == null ? "" : String.valueOf(value);
  }
}
