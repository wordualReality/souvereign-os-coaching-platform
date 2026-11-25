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

/**
 * Same-QS D1/D2 correction only: coherent exact retry after copy edit+review,
 * same-key source/revision 409, version-mismatch 422. Does not rerun R01-R09.
 */
public final class JourneyCoachDraftReuseCorrectionTest {
  private static final String TENANT = JourneyPathTest.TENANT_A;
  private static final String GOAL = "Build a calm two-source practice";
  private static final String PROPOSALS = "/project-b/v1/tenants/" + TENANT + "/journeys/draft-proposals";
  private static final String COMMIT = PROPOSALS + "/commit";

  public static void main(String[] args) throws Exception {
    Map<String, Actor> tokens = Map.of(
        "coach-a", new Actor(TENANT, JourneyPathTest.COACH_A, Role.COACH));
    Set<String> consent = Set.of(TENANT + "|" + JourneyPathTest.CLIENT_A);
    checkCoherentRetryAfterCopyEdit(tokens, consent);
    checkSameKeyChangedSourceAndRevision(tokens, consent);
    checkVersionMismatchDenied(tokens, consent);
    System.out.println("PASS JourneyCoachDraftReuseCorrectionTest c2_coherent_retry=true"
        + " r04_key_source_revision_409=true version_mismatch_422=true no_title_leak=true test_only=true");
  }

  private static void checkCoherentRetryAfterCopyEdit(Map<String, Actor> tokens, Set<String> consent)
      throws Exception {
    Path journal = Files.createTempDirectory("arcava-c19-reuse-c2").resolve("journal.ndjson");
    JourneyHttpServer server = JourneyHttpServer.start(journal, tokens, consent);
    try {
      int port = server.port();
      Saved source = saveAdmitted(port, "c2-save-a", "C2 source A");
      long beforeReuse = lines(journal);
      HttpResponse<String> copied = reuse(port, source.id, source.revision, "C2 source A Kopie", "c2-key");
      check(copied.statusCode() == 201, "C2 first reuse " + copied.body());
      String copyId = JsonMini.text(data(copied.body()).get("draft_id"));
      check(Long.valueOf(1).equals(data(copied.body()).get("revision")), "C2 copy starts at revision 1");
      check("NONE".equals(data(copied.body()).get("review_state")), "C2 copy review none");
      check(lines(journal) == beforeReuse + 1, "C2 one reuse append");

      HttpResponse<String> opened = request(port, "GET", drafts(TENANT) + "/" + copyId, "coach-a", null, null);
      List<Map<String, Object>> edited = objects(data(opened.body()).get("steps"));
      edited.get(0).put("title", "Edited copy settle");
      HttpResponse<String> savedCopy = save(port, "c2-save-copy", "C2 edited copy", edited, copyId,
          JsonMini.integer(data(opened.body()).get("revision")));
      check(savedCopy.statusCode() == 201, "C2 copy save");
      long editedRevision = JsonMini.integer(data(savedCopy.body()).get("revision"));
      check(editedRevision > 1, "C2 copy revision advanced");
      HttpResponse<String> reviewed = request(port, "POST", drafts(TENANT) + "/" + copyId + "/local-review",
          "coach-a", "c2-review-copy", JsonMini.write(Map.of(
              "draft_id", copyId, "expected_revision", editedRevision)));
      check(reviewed.statusCode() == 201 && "ACCEPTED".equals(data(reviewed.body()).get("review_state")),
          "C2 copy reviewed");
      HttpResponse<String> current = request(port, "GET", drafts(TENANT) + "/" + copyId, "coach-a", null, null);
      Map<String, Object> currentData = data(current.body());
      HttpResponse<String> original = request(port, "GET", drafts(TENANT) + "/" + source.id, "coach-a", null, null);
      check(source.revision == JsonMini.integer(data(original.body()).get("revision")),
          "C2 original revision unchanged");
      long afterEdit = lines(journal);

      server.stop();
      server = JourneyHttpServer.start(journal, tokens, consent);
      port = server.port();
      HttpResponse<String> replayed = reuse(port, source.id, source.revision, "C2 source A Kopie", "c2-key");
      check(replayed.statusCode() == 201, "C2 retry after restart " + replayed.body());
      Map<String, Object> replay = data(replayed.body());
      check(copyId.equals(replay.get("draft_id")), "C2 same copy id");
      check(lines(journal) == afterEdit, "C2 retry is not an append");
      check(currentData.get("revision").equals(replay.get("revision")), "C2 retry revision matches current copy");
      check(!Long.valueOf(1).equals(replay.get("revision")), "C2 retry is not frozen revision 1");
      check("C2 edited copy".equals(replay.get("title")), "C2 retry title matches edited copy");
      check("Edited copy settle".equals(objects(replay.get("steps")).get(0).get("title"))
          || "Edited copy settle".equals(String.valueOf(objects(replay.get("steps")).get(0).get("title"))),
          "C2 retry steps match edited copy");
      check(String.valueOf(currentData.get("digest")).equals(String.valueOf(replay.get("digest"))),
          "C2 retry digest matches current copy");
      check("ACCEPTED".equals(replay.get("review_state")), "C2 retry review_state current");
      Map<String, Object> receipt = JsonMini.object(replay.get("review_receipt"));
      check(receipt.get("revision").equals(replay.get("revision")),
          "C2 receipt revision matches response revision");
      check(String.valueOf(receipt.get("digest")).equals(String.valueOf(replay.get("digest"))),
          "C2 receipt digest matches response digest");
      HttpResponse<String> originalAfter = request(port, "GET", drafts(TENANT) + "/" + source.id,
          "coach-a", null, null);
      check(source.revision == JsonMini.integer(data(originalAfter.body()).get("revision"))
          && "C2 source A".equals(data(originalAfter.body()).get("title")),
          "C2 original unchanged after retry");
    } finally {
      server.stop();
    }
  }

  private static void checkSameKeyChangedSourceAndRevision(Map<String, Actor> tokens, Set<String> consent)
      throws Exception {
    Path journal = Files.createTempDirectory("arcava-c19-reuse-c1-key").resolve("journal.ndjson");
    JourneyHttpServer server = JourneyHttpServer.start(journal, tokens, consent);
    try {
      int port = server.port();
      Saved sourceA = saveAdmitted(port, "c1-save-a", "C1 source A");
      Saved sourceB = saveAdmitted(port, "c1-save-b", "C1 source B");
      HttpResponse<String> copied = reuse(port, sourceA.id, sourceA.revision, "Shared copy title", "shared-key");
      check(copied.statusCode() == 201, "shared-key first reuse");
      long committed = lines(journal);
      HttpResponse<String> otherSource = reuse(port, sourceB.id, sourceB.revision, "Shared copy title", "shared-key");
      check(otherSource.statusCode() == 409 && otherSource.body().contains("IDEMPOTENCY_CONFLICT")
          && !otherSource.body().contains("\"data\"")
          && !otherSource.body().contains("C1 source B"),
          "same key changed source 409");
      HttpResponse<String> otherRevision = reuse(port, sourceA.id, sourceA.revision + 1,
          "Shared copy title", "shared-key");
      check(otherRevision.statusCode() == 409 && otherRevision.body().contains("IDEMPOTENCY_CONFLICT")
          && !otherRevision.body().contains("\"data\""),
          "same key changed revision 409");
      check(lines(journal) == committed, "conflict is not a write");
    } finally {
      server.stop();
    }
  }

  private static void checkVersionMismatchDenied(Map<String, Actor> tokens, Set<String> consent) throws Exception {
    Path journal = Files.createTempDirectory("arcava-c19-reuse-ver").resolve("journal.ndjson");
    UUID draftId = UUID.fromString("c19c19c1-0000-4000-8000-000000000031");
    String ref = GoalProposalAdapter.CALM_ID + "@c19-calm-v-not-current";
    String stepsJson = "[{\"step_id\":\"step.c19.settle\",\"title\":\"Hidden version mismatch\","
        + "\"published_version_ref\":" + JsonMini.quote(ref)
        + ",\"receipt_sha256\":" + JsonMini.quote(GoalProposalAdapter.CALM_HASH)
        + ",\"approved\":true,\"rights_granted\":true}]";
    Files.writeString(journal, "{\"op\":\"create\",\"tenant_id\":" + JsonMini.quote(TENANT)
        + ",\"subject_id\":" + JsonMini.quote(JourneyPathTest.COACH_A)
        + ",\"key\":\"c2-ver-create\",\"title\":\"Hidden version mismatch draft\",\"draft_id\":"
        + JsonMini.quote(draftId.toString()) + ",\"origin\":\"C19_GOAL_DRAFT\"}\n"
        + "{\"op\":\"update\",\"tenant_id\":" + JsonMini.quote(TENANT)
        + ",\"subject_id\":" + JsonMini.quote(JourneyPathTest.COACH_A)
        + ",\"draft_id\":" + JsonMini.quote(draftId.toString())
        + ",\"expected_revision\":1,\"title\":\"Hidden version mismatch draft\",\"steps\":" + stepsJson
        + ",\"origin\":\"C19_GOAL_DRAFT\"}\n");
    JourneyHttpServer server = JourneyHttpServer.start(journal, tokens, consent);
    try {
      HttpResponse<String> denied = reuse(server.port(), draftId.toString(), 2, "Version copy", "c2-ver");
      check(denied.statusCode() == 422 && denied.body().contains("\"error\"")
          && !denied.body().contains("\"data\"")
          && !denied.body().contains("Hidden version")
          && !denied.body().contains(GoalProposalAdapter.CALM_HASH),
          "version-mismatch " + denied.statusCode() + " " + denied.body());
      check(lines(journal) == 2, "version-mismatch is not a write");
    } finally {
      server.stop();
    }
  }

  private static Saved saveAdmitted(int port, String key, String title) throws Exception {
    HttpResponse<String> preview = request(port, "POST", PROPOSALS, "coach-a", null, proposeBody());
    check(preview.statusCode() == 200, "propose " + title);
    List<Map<String, Object>> steps = objects(data(preview.body()).get("steps"));
    steps.remove(2);
    HttpResponse<String> saved = save(port, key, title, steps, null, null);
    check(saved.statusCode() == 201, "save " + title + " " + saved.body());
    return new Saved(JsonMini.text(data(saved.body()).get("draft_id")),
        JsonMini.integer(data(saved.body()).get("revision")));
  }

  private static HttpResponse<String> reuse(int port, String sourceId, long revision, String title, String key)
      throws Exception {
    return request(port, "POST", drafts(TENANT) + "/" + sourceId + "/reuse", "coach-a", key,
        JsonMini.write(Map.of("expected_revision", revision, "title", title)));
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

  private record Saved(String id, long revision) {}
}
