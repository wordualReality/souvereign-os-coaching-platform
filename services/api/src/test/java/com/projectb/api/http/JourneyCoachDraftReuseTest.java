package com.projectb.api.http;

import static com.projectb.api.http.JourneyPathTest.check;
import static com.projectb.api.http.JourneyPathTest.drafts;
import static com.projectb.api.http.JourneyPathTest.request;

import java.net.http.HttpResponse;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import com.projectb.api.domain.GoalProposalAdapter;
import com.projectb.api.domain.JourneyJournal;
import com.projectb.api.domain.JourneyKernel.Actor;
import com.projectb.api.domain.JourneyKernel.Role;
import com.projectb.api.json.JsonMini;

/** R01–R08 coach reuse of an owned saved C19 draft. Fixture tokens are not PIAC. */
public final class JourneyCoachDraftReuseTest {
  private static final String TENANT = JourneyPathTest.TENANT_A;
  private static final String PEER = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
  private static final String GOAL = "Build a calm two-source practice";
  private static final String PROPOSALS = "/project-b/v1/tenants/" + TENANT + "/journeys/draft-proposals";
  private static final String COMMIT = PROPOSALS + "/commit";

  public static void main(String[] args) throws Exception {
    Path journal = Files.createTempDirectory("arcava-c19-reuse").resolve("journal.ndjson");
    Map<String, Actor> tokens = Map.of(
        "coach-a", new Actor(TENANT, JourneyPathTest.COACH_A, Role.COACH),
        "coach-peer", new Actor(TENANT, PEER, Role.COACH),
        "coach-b", new Actor("22222222-2222-4222-8222-222222222222", JourneyPathTest.COACH_A, Role.COACH),
        "client-a", new Actor(TENANT, JourneyPathTest.CLIENT_A, Role.CLIENT));
    Set<String> consent = Set.of(TENANT + "|" + JourneyPathTest.CLIENT_A);
    JourneyHttpServer server = JourneyHttpServer.start(journal, tokens, consent);
    try {
      int port = server.port();
      HttpResponse<String> preview = request(port, "POST", PROPOSALS, "coach-a", null, proposeBody());
      check(preview.statusCode() == 200, "propose " + preview.body());
      List<Map<String, Object>> steps = objects(data(preview.body()).get("steps"));
      steps.remove(2);
      HttpResponse<String> saved = save(port, "ru-save-1", "Alpha calm draft", steps, null, null);
      check(saved.statusCode() == 201, "save source " + saved.body());
      String sourceId = JsonMini.text(data(saved.body()).get("draft_id"));
      long sourceRev = JsonMini.integer(data(saved.body()).get("revision"));
      HttpResponse<String> reviewed = request(port, "POST", drafts(TENANT) + "/" + sourceId + "/local-review",
          "coach-a", "ru-review-1", JsonMini.write(Map.of(
              "draft_id", sourceId, "expected_revision", sourceRev)));
      check(reviewed.statusCode() == 201, "source review " + reviewed.body());
      check("ACCEPTED".equals(data(reviewed.body()).get("review_state")), "source keeps accepted review");
      byte[] beforeReuse = Files.readAllBytes(journal);
      long beforeLines = lines(journal);

      HttpResponse<String> copied = reuse(port, sourceId, sourceRev, "Alpha calm draft Kopie", "ru-copy-1", "coach-a");
      check(copied.statusCode() == 201, "R01 reuse " + copied.body());
      Map<String, Object> copy = data(copied.body());
      String copyId = JsonMini.text(copy.get("draft_id"));
      check(!sourceId.equals(copyId), "R01 new draft id");
      check("Alpha calm draft Kopie".equals(copy.get("title")), "R01 new title");
      check(Long.valueOf(1).equals(copy.get("revision")), "R01 fresh revision");
      check("draft".equals(copy.get("status")) && "DRAFT".equals(copy.get("publication_state")), "R01 unpublished");
      check("NONE".equals(copy.get("review_state")) && copy.get("review_receipt") == null
          && !copied.body().contains("reviewer_id"), "R01 no inherited review");
      check(Boolean.TRUE.equals(copy.get("test_only")), "R01 test only");
      List<Map<String, Object>> copySteps = objects(copy.get("steps"));
      check(copySteps.size() == 2, "R01 two steps");
      check("Settle the breath".equals(copySteps.get(0).get("title"))
          && "step.c19.settle".equals(copySteps.get(0).get("step_id")), "R01 first step");
      check("step.c19.focus".equals(copySteps.get(1).get("step_id")), "R01 second step order");
      String calmRef = GoalProposalAdapter.CALM_ID + "@" + GoalProposalAdapter.CALM_VERSION;
      check(calmRef.equals(nested(copySteps.get(0), "published_version_ref"))
          || calmRef.equals(nestedSource(copySteps.get(0), "candidate_id") + "@"
          + nestedSource(copySteps.get(0), "version")), "R01 admitted pins");
      check(lines(journal) == beforeLines + 1, "R01 one reuse append");

      HttpResponse<String> original = request(port, "GET", drafts(TENANT) + "/" + sourceId, "coach-a", null, null);
      check(original.statusCode() == 200
          && "Alpha calm draft".equals(data(original.body()).get("title"))
          && Long.valueOf(sourceRev).equals(data(original.body()).get("revision"))
          && "ACCEPTED".equals(data(original.body()).get("review_state")), "R01 original unchanged");
      byte[] afterReuse = Files.readAllBytes(journal);
      check(afterReuse.length > beforeReuse.length
          && java.util.Arrays.equals(beforeReuse, java.util.Arrays.copyOf(afterReuse, beforeReuse.length)),
          "R01 journal only appended");

      HttpResponse<String> retry = reuse(port, sourceId, sourceRev, "Alpha calm draft Kopie", "ru-copy-1", "coach-a");
      check(retry.statusCode() == 201 && copyId.equals(data(retry.body()).get("draft_id")), "R04 idempotent retry");
      check(lines(journal) == beforeLines + 1, "R04 no duplicate event");

      HttpResponse<String> conflict = reuse(port, sourceId, sourceRev, "Other title", "ru-copy-1", "coach-a");
      check(conflict.statusCode() == 409 && conflict.body().contains("IDEMPOTENCY_CONFLICT")
          && !conflict.body().contains("\"data\""), "R04 changed title same key");
      check(lines(journal) == beforeLines + 1, "R04 conflict is not a write");

      HttpResponse<String> stale = reuse(port, sourceId, sourceRev - 1, "Stale copy", "ru-stale-1", "coach-a");
      check(stale.statusCode() == 409 && stale.body().contains("STALE_REVISION")
          && !stale.body().contains("Alpha calm draft"), "R05 stale source");

      HttpResponse<String> extra = request(port, "POST", reusePath(sourceId), "coach-a", "ru-extra-1",
          JsonMini.write(Map.of("expected_revision", sourceRev, "title", "Tamper",
              "steps", List.of(), "tenant_id", TENANT)));
      check(extra.statusCode() == 422 && !extra.body().contains("\"data\""), "R06 extra fields");

      HttpResponse<String> getReuse = request(port, "GET", reusePath(sourceId), "coach-a", null, null);
      check(getReuse.statusCode() == 404, "R08 no GET reuse");

      checkDenied(port, sourceId, sourceRev, "coach-peer", "R06 peer");
      checkDenied(port, sourceId, sourceRev, "coach-b", "R06 foreign");
      checkDenied(port, sourceId, sourceRev, "client-a", "R06 client");

      HttpResponse<String> listed = request(port, "GET", drafts(TENANT), "coach-a", null, null);
      String listBody = listed.body();
      check(listBody.contains(sourceId) && listBody.contains(copyId), "R02 both listed");

      HttpResponse<String> opened = request(port, "GET", drafts(TENANT) + "/" + copyId, "coach-a", null, null);
      check(opened.statusCode() == 200 && "NONE".equals(data(opened.body()).get("review_state")), "R02 open copy");
      List<Map<String, Object>> edited = objects(data(opened.body()).get("steps"));
      edited.get(0).put("title", "Edited settle");
      HttpResponse<String> savedCopy = save(port, "ru-save-copy", "Alpha calm draft Kopie", edited, copyId,
          JsonMini.integer(data(opened.body()).get("revision")));
      check(savedCopy.statusCode() == 201, "R02 independent save");
      HttpResponse<String> stillOriginal = request(port, "GET", drafts(TENANT) + "/" + sourceId, "coach-a", null, null);
      check("Settle the breath".equals(objects(data(stillOriginal.body()).get("steps")).get(0).get("title"))
          || stepTitle(objects(data(stillOriginal.body()).get("steps")).get(0)).equals("Settle the breath"),
          "R02 original steps unchanged");

      HttpResponse<String> copyReview = request(port, "POST", drafts(TENANT) + "/" + copyId + "/local-review",
          "coach-a", "ru-review-copy", JsonMini.write(Map.of(
              "draft_id", copyId,
              "expected_revision", JsonMini.integer(data(savedCopy.body()).get("revision")))));
      check(copyReview.statusCode() == 201 && "ACCEPTED".equals(data(copyReview.body()).get("review_state")),
          "R02 copy review independent");
      HttpResponse<String> originalAfterCopyReview = request(port, "GET", drafts(TENANT) + "/" + sourceId,
          "coach-a", null, null);
      check("ACCEPTED".equals(data(originalAfterCopyReview.body()).get("review_state")),
          "R02 original review intact");

      HttpResponse<String> copyPreview = request(port, "GET",
          drafts(TENANT) + "/" + copyId + "/client-preview?expected_revision="
              + JsonMini.integer(data(savedCopy.body()).get("revision")),
          "coach-a", null, null);
      check(copyPreview.statusCode() == 200 && Boolean.TRUE.equals(data(copyPreview.body()).get("preview_only")),
          "R02 copy preview");

      HttpResponse<String> publishCopy = request(port, "POST", drafts(TENANT) + "/" + copyId + "/publish",
          "coach-a", "ru-publish-copy", JsonMini.write(Map.of("expected_draft_version",
              JsonMini.integer(data(savedCopy.body()).get("revision")))));
      check(publishCopy.statusCode() == 403, "R08 copy cannot publish");
      HttpResponse<String> publishSource = request(port, "POST", drafts(TENANT) + "/" + sourceId + "/publish",
          "coach-a", "ru-publish-source", JsonMini.write(Map.of("expected_draft_version", sourceRev)));
      check(publishSource.statusCode() == 403, "R08 source cannot publish");

      UUID unknown = UUID.fromString("aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee");
      HttpResponse<String> missing = reuse(port, unknown.toString(), 1, "Ghost", "ru-missing", "coach-a");
      check(missing.statusCode() == 404 && !missing.body().contains("\"data\""), "R05 unknown");

      server.stop();
      server = JourneyHttpServer.start(journal, tokens, consent);
      port = server.port();
      HttpResponse<String> restoredCopy = request(port, "GET", drafts(TENANT) + "/" + copyId, "coach-a", null, null);
      HttpResponse<String> restoredSource = request(port, "GET", drafts(TENANT) + "/" + sourceId, "coach-a", null, null);
      check(restoredCopy.statusCode() == 200 && copyId.equals(data(restoredCopy.body()).get("draft_id")),
          "R03 restart copy");
      check(restoredSource.statusCode() == 200 && sourceRev == JsonMini.integer(data(restoredSource.body()).get("revision"))
          && "ACCEPTED".equals(data(restoredSource.body()).get("review_state")), "R03 restart original");
      HttpResponse<String> replayed = reuse(port, sourceId, sourceRev, "Alpha calm draft Kopie", "ru-copy-1", "coach-a");
      check(replayed.statusCode() == 201 && copyId.equals(data(replayed.body()).get("draft_id")),
          "R04 restart idempotent");
    } finally {
      server.stop();
    }
    checkEmptyDenied(tokens, consent);
    checkLegacyOriginDenied(tokens, consent);
    checkWrongPinDenied(tokens, consent);
    checkWithdrawnDenied(tokens, consent);
    checkAppendFailureIsolated(tokens, consent);
    System.out.println("PASS JourneyCoachDraftReuseTest r01_copy=true r02_independent=true r03_restart=true"
        + " r04_idempotent=true r05_fail_closed=true r06_role_deny=true r07_append_fail=true"
        + " r08_no_publish=true test_only=true");
  }

  private static void checkEmptyDenied(Map<String, Actor> tokens, Set<String> consent) throws Exception {
    Path journal = Files.createTempDirectory("arcava-c19-reuse-empty").resolve("journal.ndjson");
    UUID draftId = UUID.fromString("c19c19c1-0000-4000-8000-000000000021");
    Files.writeString(journal, "{\"op\":\"create\",\"tenant_id\":" + JsonMini.quote(TENANT)
        + ",\"subject_id\":" + JsonMini.quote(JourneyPathTest.COACH_A)
        + ",\"key\":\"ru-empty-create\",\"title\":\"Empty origin draft\",\"draft_id\":"
        + JsonMini.quote(draftId.toString()) + ",\"origin\":\"C19_GOAL_DRAFT\"}\n");
    JourneyHttpServer server = JourneyHttpServer.start(journal, tokens, consent);
    try {
      HttpResponse<String> denied = reuse(server.port(), draftId.toString(), 1, "Empty copy", "ru-empty", "coach-a");
      check(denied.statusCode() == 422 && !denied.body().contains("Empty origin"), "R05 empty steps");
      check(lines(journal) == 1, "R05 empty is not a write");
    } finally {
      server.stop();
    }
  }

  private static void checkLegacyOriginDenied(Map<String, Actor> tokens, Set<String> consent) throws Exception {
    Path journal = Files.createTempDirectory("arcava-c19-reuse-origin").resolve("journal.ndjson");
    UUID draftId = UUID.fromString("c19c19c1-0000-4000-8000-000000000022");
    String stepsJson = admittedStepsJson();
    Files.writeString(journal, "{\"op\":\"create\",\"tenant_id\":" + JsonMini.quote(TENANT)
        + ",\"subject_id\":" + JsonMini.quote(JourneyPathTest.COACH_A)
        + ",\"key\":\"ru-origin-create\",\"title\":\"Hidden origin draft\",\"draft_id\":"
        + JsonMini.quote(draftId.toString()) + "}\n"
        + "{\"op\":\"update\",\"tenant_id\":" + JsonMini.quote(TENANT)
        + ",\"subject_id\":" + JsonMini.quote(JourneyPathTest.COACH_A)
        + ",\"draft_id\":" + JsonMini.quote(draftId.toString())
        + ",\"expected_revision\":1,\"title\":\"Hidden origin draft\",\"steps\":" + stepsJson + "}\n");
    JourneyHttpServer server = JourneyHttpServer.start(journal, tokens, consent);
    try {
      HttpResponse<String> denied = reuse(server.port(), draftId.toString(), 2, "Origin copy", "ru-origin", "coach-a");
      check(denied.statusCode() == 422 && !denied.body().contains("Hidden origin"), "R05 originless");
    } finally {
      server.stop();
    }
  }

  private static void checkWrongPinDenied(Map<String, Actor> tokens, Set<String> consent) throws Exception {
    Path journal = Files.createTempDirectory("arcava-c19-reuse-pin").resolve("journal.ndjson");
    UUID draftId = UUID.fromString("c19c19c1-0000-4000-8000-000000000023");
    String stepsJson = "[{\"step_id\":\"step.c19.settle\",\"title\":\"Hidden pin\","
        + "\"published_version_ref\":" + JsonMini.quote(GoalProposalAdapter.CALM_ID + "@" + GoalProposalAdapter.CALM_VERSION)
        + ",\"receipt_sha256\":\"deadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef\","
        + "\"approved\":true,\"rights_granted\":true}]";
    Files.writeString(journal, seedUpdate(draftId, "Hidden pin draft", "ru-pin-create", stepsJson));
    JourneyHttpServer server = JourneyHttpServer.start(journal, tokens, consent);
    try {
      HttpResponse<String> denied = reuse(server.port(), draftId.toString(), 2, "Pin copy", "ru-pin", "coach-a");
      check(denied.statusCode() == 422 && !denied.body().contains("Hidden pin")
          && !denied.body().contains("deadbeef"), "R05 wrong pin");
    } finally {
      server.stop();
    }
  }

  private static void checkWithdrawnDenied(Map<String, Actor> tokens, Set<String> consent) throws Exception {
    Path journal = Files.createTempDirectory("arcava-c19-reuse-withdrawn").resolve("journal.ndjson");
    UUID draftId = UUID.fromString("c19c19c1-0000-4000-8000-000000000024");
    String ref = GoalProposalAdapter.WITHDRAWN_ID + "@c19-withdrawn-v1";
    String stepsJson = "[{\"step_id\":\"step.c19.settle\",\"title\":\"Hidden withdrawn\","
        + "\"published_version_ref\":" + JsonMini.quote(ref)
        + ",\"receipt_sha256\":\"c19c333333333333333333333333333333333333333333333333333333333333\","
        + "\"approved\":true,\"rights_granted\":true}]";
    Files.writeString(journal, seedUpdate(draftId, "Hidden withdrawn draft", "ru-wd-create", stepsJson));
    JourneyHttpServer server = JourneyHttpServer.start(journal, tokens, consent);
    try {
      HttpResponse<String> denied = reuse(server.port(), draftId.toString(), 2, "Withdrawn copy", "ru-wd", "coach-a");
      check(denied.statusCode() == 422 && !denied.body().contains("Hidden withdrawn"), "R05 withdrawn");
    } finally {
      server.stop();
    }
  }

  private static void checkAppendFailureIsolated(Map<String, Actor> tokens, Set<String> consent) throws Exception {
    Path journal = Files.createTempDirectory("arcava-c19-reuse-fail").resolve("journal.ndjson");
    HttpResponse<String> saved;
    String sourceId;
    long sourceRev;
    JourneyHttpServer prepared = JourneyHttpServer.start(journal, tokens, consent);
    try {
      int port = prepared.port();
      HttpResponse<String> preview = request(port, "POST", PROPOSALS, "coach-a", null, proposeBody());
      List<Map<String, Object>> steps = objects(data(preview.body()).get("steps"));
      steps.remove(2);
      saved = save(port, "ru-fail-save", "Fail source", steps, null, null);
      sourceId = JsonMini.text(data(saved.body()).get("draft_id"));
      sourceRev = JsonMini.integer(data(saved.body()).get("revision"));
    } finally {
      prepared.stop();
    }
    long committed = lines(journal);
    JourneyJournal blocked = JourneyJournal.open(journal, (path, line) -> {
      throw new java.io.IOException("injected append failure");
    });
    JourneyHttpServer failing = JourneyHttpServer.start(blocked, tokens, consent);
    try {
      HttpResponse<String> denied = reuse(failing.port(), sourceId, sourceRev, "Fail copy", "ru-fail-copy", "coach-a");
      check(denied.statusCode() == 503 && denied.body().contains("PERSISTENCE_FAILED")
          && !denied.body().contains("\"data\""), "R07 injected append " + denied.body());
      check(lines(journal) == committed, "R07 no ghost record");
    } finally {
      failing.stop();
    }
    JourneyHttpServer recovered = JourneyHttpServer.start(journal, tokens, consent);
    try {
      HttpResponse<String> listed = request(recovered.port(), "GET", drafts(TENANT), "coach-a", null, null);
      check(listed.body().contains(sourceId) && !listed.body().contains("Fail copy"), "R07 restart no ghost");
      HttpResponse<String> retry = reuse(recovered.port(), sourceId, sourceRev, "Fail copy", "ru-fail-copy", "coach-a");
      check(retry.statusCode() == 201 && "Fail copy".equals(data(retry.body()).get("title"))
          && !sourceId.equals(data(retry.body()).get("draft_id")), "R07 exact retry succeeds");
    } finally {
      recovered.stop();
    }
  }

  private static void checkDenied(int port, String sourceId, long revision, String token, String label)
      throws Exception {
    HttpResponse<String> result = reuse(port, sourceId, revision, "Denied copy", "ru-deny-" + token, token);
    check(result.statusCode() == 403 && result.body().contains("\"error\"")
        && !result.body().contains("\"data\"")
        && !result.body().contains("Alpha calm draft"),
        label + " " + result.statusCode() + " " + result.body());
  }

  private static HttpResponse<String> reuse(int port, String sourceId, long revision, String title, String key,
                                            String token) throws Exception {
    return request(port, "POST", reusePath(sourceId), token, key,
        JsonMini.write(Map.of("expected_revision", revision, "title", title)));
  }

  private static String reusePath(String sourceId) {
    return drafts(TENANT) + "/" + sourceId + "/reuse";
  }

  private static HttpResponse<String> save(int port, String key, String title, List<Map<String, Object>> steps,
                                           String draftId, Long revision) throws Exception {
    Map<String, Object> body = new java.util.LinkedHashMap<>();
    body.put("learning_goal", GOAL);
    body.put("title", title);
    body.put("steps", steps);
    if (draftId != null) body.put("draft_id", draftId);
    if (revision != null) body.put("expected_revision", revision);
    return request(port, "POST", COMMIT, "coach-a", key, JsonMini.write(body));
  }

  private static String proposeBody() {
    return JsonMini.write(Map.of("learning_goal", GOAL,
        "candidate_ids", List.of(GoalProposalAdapter.CALM_ID, GoalProposalAdapter.FOCUS_ID)));
  }

  private static String seedUpdate(UUID draftId, String title, String key, String stepsJson) {
    return "{\"op\":\"create\",\"tenant_id\":" + JsonMini.quote(TENANT)
        + ",\"subject_id\":" + JsonMini.quote(JourneyPathTest.COACH_A)
        + ",\"key\":" + JsonMini.quote(key) + ",\"title\":" + JsonMini.quote(title)
        + ",\"draft_id\":" + JsonMini.quote(draftId.toString()) + ",\"origin\":\"C19_GOAL_DRAFT\"}\n"
        + "{\"op\":\"update\",\"tenant_id\":" + JsonMini.quote(TENANT)
        + ",\"subject_id\":" + JsonMini.quote(JourneyPathTest.COACH_A)
        + ",\"draft_id\":" + JsonMini.quote(draftId.toString())
        + ",\"expected_revision\":1,\"title\":" + JsonMini.quote(title) + ",\"steps\":" + stepsJson
        + ",\"origin\":\"C19_GOAL_DRAFT\"}\n";
  }

  private static String admittedStepsJson() {
    return "[{\"step_id\":\"step.c19.settle\",\"title\":\"Settle the breath\","
        + "\"published_version_ref\":" + JsonMini.quote(GoalProposalAdapter.CALM_ID + "@" + GoalProposalAdapter.CALM_VERSION)
        + ",\"receipt_sha256\":" + JsonMini.quote(GoalProposalAdapter.CALM_HASH)
        + ",\"approved\":true,\"rights_granted\":true}]";
  }

  private static long lines(Path journal) throws Exception {
    if (!Files.exists(journal)) return 0;
    String text = Files.readString(journal);
    if (text.isEmpty()) return 0;
    int count = 0;
    for (int i = 0; i < text.length(); i++) if (text.charAt(i) == '\n') count++;
    if (!text.endsWith("\n")) count++;
    return count;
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

  private static String nested(Map<String, Object> step, String key) {
    Object value = step.get(key);
    return value == null ? "" : String.valueOf(value);
  }

  @SuppressWarnings("unchecked")
  private static String nestedSource(Map<String, Object> step, String key) {
    Object source = step.get("source");
    if (!(source instanceof Map<?, ?> map)) return "";
    Object value = ((Map<String, Object>) map).get(key);
    return value == null ? "" : String.valueOf(value);
  }

  private static String stepTitle(Map<String, Object> step) {
    Object title = step.get("title");
    return title == null ? "" : String.valueOf(title);
  }
}
