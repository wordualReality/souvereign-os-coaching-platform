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
import com.projectb.api.domain.JourneyKernel.Actor;
import com.projectb.api.domain.JourneyKernel.Role;
import com.projectb.api.json.JsonMini;

/** P01–P07 coach client-view preview HTTP seam. Fixture tokens are not PIAC. */
public final class JourneyCoachPreviewTest {
  private static final String TENANT = JourneyPathTest.TENANT_A;
  private static final String PEER = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
  private static final String GOAL = "Build a calm two-source practice";
  private static final String PROPOSALS = "/project-b/v1/tenants/" + TENANT + "/journeys/draft-proposals";
  private static final String COMMIT = PROPOSALS + "/commit";

  public static void main(String[] args) throws Exception {
    Path journal = Files.createTempDirectory("arcava-c19-preview").resolve("journal.ndjson");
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
      HttpResponse<String> first = save(port, "pv-save-1", "Alpha calm draft", steps, null, null);
      HttpResponse<String> second = save(port, "pv-save-2", "Beta focus draft", steps, null, null);
      HttpResponse<String> third = save(port, "pv-save-3", "Gamma calm draft", steps, null, null);
      String idA = JsonMini.text(data(first.body()).get("draft_id"));
      String idB = JsonMini.text(data(second.body()).get("draft_id"));
      String idC = JsonMini.text(data(third.body()).get("draft_id"));
      long revA = JsonMini.integer(data(first.body()).get("revision"));
      long revB = JsonMini.integer(data(second.body()).get("revision"));
      long revC = JsonMini.integer(data(third.body()).get("revision"));
      byte[] beforePreview = Files.readAllBytes(journal);

      HttpResponse<String> viewA = request(port, "GET", clientPreview(idA, revA), "coach-a", null, null);
      HttpResponse<String> viewB = request(port, "GET", clientPreview(idB, revB), "coach-a", null, null);
      HttpResponse<String> viewC = request(port, "GET", clientPreview(idC, revC), "coach-a", null, null);
      check(viewA.statusCode() == 200 && "Alpha calm draft".equals(data(viewA.body()).get("title")),
          "P01 alpha " + viewA.body());
      check(viewB.statusCode() == 200 && "Beta focus draft".equals(data(viewB.body()).get("title")), "P01 beta");
      check(viewC.statusCode() == 200 && "Gamma calm draft".equals(data(viewC.body()).get("title")), "P01 gamma");
      check(idA.equals(data(viewA.body()).get("draft_id")) && Long.valueOf(revA).equals(data(viewA.body()).get("revision")),
          "P01 exact id and revision");
      List<Map<String, Object>> previewSteps = objects(data(viewA.body()).get("steps"));
      check(previewSteps.size() == 2, "P01 two saved steps");
      check("step.c19.settle".equals(previewSteps.get(0).get("step_id"))
          && "Settle the breath".equals(previewSteps.get(0).get("title"))
          && Long.valueOf(1).equals(previewSteps.get(0).get("ordinal")), "P01 first step order");
      check("step.c19.focus".equals(previewSteps.get(1).get("step_id"))
          && Long.valueOf(2).equals(previewSteps.get(1).get("ordinal")), "P01 second step order");
      check(Boolean.TRUE.equals(data(viewA.body()).get("test_only"))
          && Boolean.TRUE.equals(data(viewA.body()).get("preview_only"))
          && Boolean.FALSE.equals(data(viewA.body()).get("assignable"))
          && Boolean.FALSE.equals(data(viewA.body()).get("published")), "P03 flags");
      check(!viewA.body().contains(GoalProposalAdapter.CALM_HASH)
          && !viewA.body().contains("review_receipt")
          && !viewA.body().contains("reviewer_id")
          && !viewA.body().contains("digest")
          && !viewA.body().contains("content_hash")
          && !viewA.body().contains(JourneyPathTest.COACH_A), "P03 no internal metadata");
      check(java.util.Arrays.equals(beforePreview, Files.readAllBytes(journal)), "P03 preview is read-only");

      HttpResponse<String> stale = request(port, "GET", clientPreview(idA, revA - 1), "coach-a", null, null);
      check(stale.statusCode() == 409 && stale.body().contains("STALE_REVISION") && !stale.body().contains("\"data\""),
          "P02 stale revision " + stale.body());
      HttpResponse<String> missingRev = request(port, "GET",
          drafts(TENANT) + "/" + idA + "/client-preview", "coach-a", null, null);
      check(missingRev.statusCode() == 422 && !missingRev.body().contains("Alpha calm draft"),
          "P02 missing revision");
      HttpResponse<String> posted = request(port, "POST", clientPreview(idA, revA), "coach-a", "pv-post", "{}");
      check(posted.statusCode() == 404, "P03 no preview write route");

      checkDenied(port, clientPreview(idA, revA), "coach-peer", 403, "P04 peer");
      checkDenied(port, clientPreview(idA, revA), "coach-b", 403, "P04 foreign tenant");
      checkDenied(port, clientPreview(idA, revA), "client-a", 403, "P04 client");
      check(!request(port, "GET", clientPreview(idA, revA), "coach-peer", null, null).body()
          .contains("Alpha calm draft"), "P04 peer hides title");

      UUID unknown = UUID.fromString("aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee");
      HttpResponse<String> missing = request(port, "GET", clientPreview(unknown.toString(), 1), "coach-a", null, null);
      check(missing.statusCode() == 404 && !missing.body().contains("\"items\"")
          && !missing.body().contains("\"steps\""), "P05 unknown draft");

      server.stop();
      server = JourneyHttpServer.start(journal, tokens, consent);
      port = server.port();
      HttpResponse<String> restored = request(port, "GET", clientPreview(idB, revB), "coach-a", null, null);
      check(restored.statusCode() == 200 && "Beta focus draft".equals(data(restored.body()).get("title"))
          && idB.equals(data(restored.body()).get("draft_id")), "P07 restart preview");
      check(java.util.Arrays.equals(beforePreview, Files.readAllBytes(journal)), "P07 restart is still read-only");
    } finally {
      server.stop();
    }
    checkLegacyOriginDenied(tokens, consent);
    checkWrongPinDenied(tokens, consent);
    System.out.println("PASS JourneyCoachPreviewTest p01_three_owned=true p02_revision_pin=true"
        + " p03_readonly_dto=true p04_role_tenant_deny=true p05_unknown=true p06_source_fail_closed=true"
        + " p07_restart=true test_only=true");
  }

  private static void checkLegacyOriginDenied(Map<String, Actor> tokens, Set<String> consent) throws Exception {
    Path journal = Files.createTempDirectory("arcava-c19-preview-legacy").resolve("journal.ndjson");
    UUID draftId = UUID.fromString("c19c19c1-0000-4000-8000-000000000013");
    String calmRef = GoalProposalAdapter.CALM_ID + "@" + GoalProposalAdapter.CALM_VERSION;
    String focusRef = GoalProposalAdapter.FOCUS_ID + "@" + GoalProposalAdapter.FOCUS_VERSION;
    String stepsJson = "[{\"step_id\":\"step.c19.settle\",\"title\":\"Settle\","
        + "\"published_version_ref\":" + JsonMini.quote(calmRef)
        + ",\"receipt_sha256\":" + JsonMini.quote(GoalProposalAdapter.CALM_HASH)
        + ",\"approved\":true,\"rights_granted\":true},"
        + "{\"step_id\":\"step.c19.focus\",\"title\":\"Focus\","
        + "\"published_version_ref\":" + JsonMini.quote(focusRef)
        + ",\"receipt_sha256\":" + JsonMini.quote(GoalProposalAdapter.FOCUS_HASH)
        + ",\"approved\":true,\"rights_granted\":true}]";
    Files.writeString(journal, "{\"op\":\"create\",\"tenant_id\":" + JsonMini.quote(TENANT)
        + ",\"subject_id\":" + JsonMini.quote(JourneyPathTest.COACH_A)
        + ",\"key\":\"pv-legacy-create\",\"title\":\"Legacy unmarked C19\",\"draft_id\":"
        + JsonMini.quote(draftId.toString()) + "}\n"
        + "{\"op\":\"update\",\"tenant_id\":" + JsonMini.quote(TENANT)
        + ",\"subject_id\":" + JsonMini.quote(JourneyPathTest.COACH_A)
        + ",\"draft_id\":" + JsonMini.quote(draftId.toString())
        + ",\"expected_revision\":1,\"title\":\"Legacy unmarked C19\",\"steps\":" + stepsJson + "}\n");
    JourneyHttpServer server = JourneyHttpServer.start(journal, tokens, consent);
    try {
      HttpResponse<String> denied = request(server.port(), "GET", clientPreview(draftId.toString(), 2),
          "coach-a", null, null);
      check(denied.statusCode() == 422 && !denied.body().contains("Legacy unmarked C19")
          && !denied.body().contains("\"data\""), "P06 originless C19 denied " + denied.body());
    } finally {
      server.stop();
    }
  }

  private static void checkWrongPinDenied(Map<String, Actor> tokens, Set<String> consent) throws Exception {
    Path journal = Files.createTempDirectory("arcava-c19-preview-pin").resolve("journal.ndjson");
    UUID draftId = UUID.fromString("c19c19c1-0000-4000-8000-000000000014");
    String calmRef = GoalProposalAdapter.CALM_ID + "@" + GoalProposalAdapter.CALM_VERSION;
    String stepsJson = "[{\"step_id\":\"step.c19.settle\",\"title\":\"Tampered settle\","
        + "\"published_version_ref\":" + JsonMini.quote(calmRef)
        + ",\"receipt_sha256\":" + JsonMini.quote("deadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef")
        + ",\"approved\":true,\"rights_granted\":true}]";
    Files.writeString(journal, "{\"op\":\"create\",\"tenant_id\":" + JsonMini.quote(TENANT)
        + ",\"subject_id\":" + JsonMini.quote(JourneyPathTest.COACH_A)
        + ",\"key\":\"pv-pin-create\",\"title\":\"Tampered pin draft\",\"draft_id\":"
        + JsonMini.quote(draftId.toString()) + ",\"origin\":\"C19_GOAL_DRAFT\"}\n"
        + "{\"op\":\"update\",\"tenant_id\":" + JsonMini.quote(TENANT)
        + ",\"subject_id\":" + JsonMini.quote(JourneyPathTest.COACH_A)
        + ",\"draft_id\":" + JsonMini.quote(draftId.toString())
        + ",\"expected_revision\":1,\"title\":\"Tampered pin draft\",\"steps\":" + stepsJson
        + ",\"origin\":\"C19_GOAL_DRAFT\"}\n");
    JourneyHttpServer server = JourneyHttpServer.start(journal, tokens, consent);
    try {
      HttpResponse<String> denied = request(server.port(), "GET", clientPreview(draftId.toString(), 2),
          "coach-a", null, null);
      check((denied.statusCode() == 422 || denied.statusCode() == 409)
          && !denied.body().contains("Tampered pin draft")
          && !denied.body().contains("deadbeef"), "P06 wrong pin denied " + denied.statusCode()
          + " " + denied.body());
    } finally {
      server.stop();
    }
  }

  private static void checkDenied(int port, String path, String token, int status, String label)
      throws Exception {
    HttpResponse<String> result = request(port, "GET", path, token, null, null);
    check(result.statusCode() == status && result.body().contains("\"error\"")
        && !result.body().contains("\"data\""), label + " " + result.statusCode() + " " + result.body());
  }

  private static String clientPreview(String draftId, long revision) {
    return drafts(TENANT) + "/" + draftId + "/client-preview?expected_revision=" + revision;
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
}
