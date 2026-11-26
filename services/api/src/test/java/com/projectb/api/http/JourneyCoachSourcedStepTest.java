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
import com.projectb.api.domain.GoalProposalAdapter;
import com.projectb.api.domain.JourneyKernel.Actor;
import com.projectb.api.domain.JourneyKernel.Role;
import com.projectb.api.json.JsonMini;

/**
 * S01–S07 coach insert of an admitted synthetic source step into an existing C19 draft.
 * Does not rerun accepted P01-P10 or R01-R09 suites.
 */
public final class JourneyCoachSourcedStepTest {
  private static final String TENANT = JourneyPathTest.TENANT_A;
  private static final String PEER = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
  private static final String GOAL = "Build a calm two-source practice";
  private static final String PROPOSALS = "/project-b/v1/tenants/" + TENANT + "/journeys/draft-proposals";
  private static final String COMMIT = PROPOSALS + "/commit";
  private static final String SOURCES = "/project-b/v1/tenants/" + TENANT + "/journeys/draft-sources";

  public static void main(String[] args) throws Exception {
    Map<String, Actor> tokens = Map.of(
        "coach-a", new Actor(TENANT, JourneyPathTest.COACH_A, Role.COACH),
        "coach-peer", new Actor(TENANT, PEER, Role.COACH),
        "coach-b", new Actor("22222222-2222-4222-8222-222222222222", JourneyPathTest.COACH_A, Role.COACH),
        "client-a", new Actor(TENANT, JourneyPathTest.CLIENT_A, Role.CLIENT));
    Set<String> consent = Set.of(TENANT + "|" + JourneyPathTest.CLIENT_A);
    checkSourceList(tokens, consent);
    checkInsertBothSourcesAndRestart(tokens, consent);
    checkCommitDenials(tokens, consent);
    checkReuseSnapshotCoherent(tokens, consent);
    System.out.println("PASS JourneyCoachSourcedStepTest s01_two_sources=true s03_insert_both=true"
        + " s04_commit_deny=true s06_reuse_snapshot=true no_title_leak=true test_only=true");
  }

  private static void checkSourceList(Map<String, Actor> tokens, Set<String> consent) throws Exception {
    Path journal = Files.createTempDirectory("arcava-c19-sources").resolve("journal.ndjson");
    Files.writeString(journal, "");
    JourneyHttpServer server = JourneyHttpServer.start(journal, tokens, consent);
    try {
      int port = server.port();
      byte[] before = Files.readAllBytes(journal);
      HttpResponse<String> listed = request(port, "GET", SOURCES, "coach-a", null, null);
      check(listed.statusCode() == 200, "S01 sources " + listed.body());
      List<Map<String, Object>> items = objects(data(listed.body()).get("items"));
      check(items.size() == 2, "S01 exactly two");
      check(GoalProposalAdapter.CALM_ID.equals(items.get(0).get("candidate_id"))
          && GoalProposalAdapter.CALM_VERSION.equals(items.get(0).get("version"))
          && GoalProposalAdapter.CALM_HASH.equals(items.get(0).get("content_hash")), "S01 calm");
      check(GoalProposalAdapter.FOCUS_ID.equals(items.get(1).get("candidate_id"))
          && GoalProposalAdapter.FOCUS_VERSION.equals(items.get(1).get("version"))
          && GoalProposalAdapter.FOCUS_HASH.equals(items.get(1).get("content_hash")), "S01 focus");
      check(Boolean.TRUE.equals(items.get(0).get("test_only"))
          && "SYNTHETIC_TEST_ONLY".equals(items.get(0).get("rights_state")), "S01 rights");
      check(java.util.Arrays.equals(before, Files.readAllBytes(journal)), "S01 no journal write");

      HttpResponse<String> extra = request(port, "GET", SOURCES + "?q=1", "coach-a", null, null);
      check(extra.statusCode() == 422 && !extra.body().contains("\"data\""), "S04 extra query");
      HttpResponse<String> posted = request(port, "POST", SOURCES, "coach-a", "s-post", "{}");
      check(posted.statusCode() == 404, "S07 no POST sources");
      checkDenied(port, "coach-b", "S04 foreign");
      checkDenied(port, "client-a", "S04 client");
      HttpResponse<String> peer = request(port, "GET", SOURCES, "coach-peer", null, null);
      check(peer.statusCode() == 200 && objects(data(peer.body()).get("items")).size() == 2,
          "S01 same-tenant coach catalog");
    } finally {
      server.stop();
    }
  }

  private static void checkInsertBothSourcesAndRestart(Map<String, Actor> tokens, Set<String> consent)
      throws Exception {
    Path journal = Files.createTempDirectory("arcava-c19-insert").resolve("journal.ndjson");
    JourneyHttpServer server = JourneyHttpServer.start(journal, tokens, consent);
    try {
      int port = server.port();
      HttpResponse<String> preview = request(port, "POST", PROPOSALS, "coach-a", null, proposeBody());
      List<Map<String, Object>> steps = objects(data(preview.body()).get("steps"));
      steps.remove(2);
      HttpResponse<String> saved = save(port, "s-save-1", "Insert source draft", steps, null, null);
      check(saved.statusCode() == 201, "save source");
      String draftId = JsonMini.text(data(saved.body()).get("draft_id"));
      long revision = JsonMini.integer(data(saved.body()).get("revision"));
      HttpResponse<String> reviewed = request(port, "POST", drafts(TENANT) + "/" + draftId + "/local-review",
          "coach-a", "s-review-1", JsonMini.write(Map.of("draft_id", draftId, "expected_revision", revision)));
      check(reviewed.statusCode() == 201 && "ACCEPTED".equals(data(reviewed.body()).get("review_state")),
          "reviewed before insert");
      HttpResponse<String> sources = request(port, "GET", SOURCES, "coach-a", null, null);
      List<Map<String, Object>> cards = objects(data(sources.body()).get("items"));
      List<Map<String, Object>> next = objects(data(saved.body()).get("steps"));
      next.add(stepFrom(cards.get(0), "Added calm settle", UUID.randomUUID().toString()));
      next.add(stepFrom(cards.get(1), "Added focus reset", UUID.randomUUID().toString()));
      long before = lines(journal);
      HttpResponse<String> committed = save(port, "s-save-2", "Insert source draft", next, draftId, revision);
      check(committed.statusCode() == 201, "S03 insert save " + committed.body());
      Map<String, Object> copy = data(committed.body());
      check(JsonMini.integer(copy.get("revision")) == revision + 1, "S03 revision advanced");
      check("INEFFECTIVE".equals(copy.get("review_state")), "S03 prior review ineffective");
      List<Map<String, Object>> savedSteps = objects(copy.get("steps"));
      check(savedSteps.size() == 4, "S03 four steps");
      check("Added calm settle".equals(savedSteps.get(2).get("title")), "S03 calm title");
      check("Added focus reset".equals(savedSteps.get(3).get("title")), "S03 focus title");
      check(!savedSteps.get(0).get("step_id").equals(savedSteps.get(2).get("step_id"))
          && !savedSteps.get(2).get("step_id").equals(savedSteps.get(3).get("step_id")),
          "S03 distinct ids");
      check(lines(journal) > before, "S03 one save append");

      server.stop();
      server = JourneyHttpServer.start(journal, tokens, consent);
      port = server.port();
      HttpResponse<String> restored = request(port, "GET", drafts(TENANT) + "/" + draftId, "coach-a", null, null);
      check(restored.statusCode() == 200, "S03 restart");
      List<Map<String, Object>> restoredSteps = objects(data(restored.body()).get("steps"));
      check(restoredSteps.size() == 4
          && "Added calm settle".equals(restoredSteps.get(2).get("title"))
          && GoalProposalAdapter.FOCUS_HASH.equals(nestedSource(restoredSteps.get(3), "content_hash")),
          "S03 restart pins");
    } finally {
      server.stop();
    }
  }

  private static void checkCommitDenials(Map<String, Actor> tokens, Set<String> consent) throws Exception {
    Path journal = Files.createTempDirectory("arcava-c19-insert-deny").resolve("journal.ndjson");
    JourneyHttpServer server = JourneyHttpServer.start(journal, tokens, consent);
    try {
      int port = server.port();
      HttpResponse<String> preview = request(port, "POST", PROPOSALS, "coach-a", null, proposeBody());
      List<Map<String, Object>> steps = objects(data(preview.body()).get("steps"));
      steps.remove(2);
      HttpResponse<String> saved = save(port, "s-deny-save", "Deny insert draft", steps, null, null);
      String draftId = JsonMini.text(data(saved.body()).get("draft_id"));
      long revision = JsonMini.integer(data(saved.body()).get("revision"));
      List<Map<String, Object>> base = objects(data(saved.body()).get("steps"));
      denyCommit(port, journal, draftId, revision, base, "unknown", "Hidden unknown",
          "c19.synthetic.course.does-not-exist", "v", "deadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef");
      denyCommit(port, journal, draftId, revision, base, "personal", "Hidden personal",
          GoalProposalAdapter.PERSONAL_ID, "pd01-preview-v1",
          "c19d444444444444444444444444444444444444444444444444444444444444");
      denyCommit(port, journal, draftId, revision, base, "withdrawn", "Hidden withdrawn",
          GoalProposalAdapter.WITHDRAWN_ID, "c19-withdrawn-v1",
          "c19c333333333333333333333333333333333333333333333333333333333333");
      denyCommit(port, journal, draftId, revision, base, "revoked", "Hidden revoked",
          GoalProposalAdapter.REVOKED_ID, "c19-revoked-v1",
          "c19e555555555555555555555555555555555555555555555555555555555555");
      denyCommit(port, journal, draftId, revision, base, "version", "Hidden version",
          GoalProposalAdapter.CALM_ID, "c19-calm-v-not-current", GoalProposalAdapter.CALM_HASH);
      denyCommit(port, journal, draftId, revision, base, "hash", "Hidden hash",
          GoalProposalAdapter.CALM_ID, GoalProposalAdapter.CALM_VERSION,
          "ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff");
      List<Map<String, Object>> duplicate = new ArrayList<>(base);
      duplicate.add(stepFrom(Map.of(
          "candidate_id", GoalProposalAdapter.CALM_ID,
          "version", GoalProposalAdapter.CALM_VERSION,
          "content_hash", GoalProposalAdapter.CALM_HASH), "Dup", JsonMini.text(base.get(0).get("step_id"))));
      long before = lines(journal);
      HttpResponse<String> dup = save(port, "s-deny-dup", "Deny insert draft", duplicate, draftId, revision);
      check(dup.statusCode() == 422 && !dup.body().contains("\"data\""), "S04 duplicate id");
      check(lines(journal) == before, "S04 duplicate is not a write");
    } finally {
      server.stop();
    }
  }

  private static void checkReuseSnapshotCoherent(Map<String, Actor> tokens, Set<String> consent)
      throws Exception {
    Path journal = Files.createTempDirectory("arcava-c19-insert-reuse").resolve("journal.ndjson");
    JourneyHttpServer server = JourneyHttpServer.start(journal, tokens, consent);
    try {
      int port = server.port();
      HttpResponse<String> preview = request(port, "POST", PROPOSALS, "coach-a", null, proposeBody());
      List<Map<String, Object>> steps = objects(data(preview.body()).get("steps"));
      steps.remove(2);
      HttpResponse<String> saved = save(port, "s-rs-save", "Snapshot source", steps, null, null);
      String sourceId = JsonMini.text(data(saved.body()).get("draft_id"));
      long sourceRev = JsonMini.integer(data(saved.body()).get("revision"));
      HttpResponse<String> copied = request(port, "POST", drafts(TENANT) + "/" + sourceId + "/reuse",
          "coach-a", "s-rs-copy", JsonMini.write(Map.of("expected_revision", sourceRev, "title", "Snapshot copy")));
      check(copied.statusCode() == 201, "reuse copy");
      String copyId = JsonMini.text(data(copied.body()).get("draft_id"));
      List<Map<String, Object>> edited = objects(data(copied.body()).get("steps"));
      edited.get(0).put("title", "Snapshot edited");
      HttpResponse<String> savedCopy = save(port, "s-rs-edit", "Snapshot edited copy", edited, copyId, 1L);
      HttpResponse<String> reviewed = request(port, "POST", drafts(TENANT) + "/" + copyId + "/local-review",
          "coach-a", "s-rs-review", JsonMini.write(Map.of(
              "draft_id", copyId,
              "expected_revision", JsonMini.integer(data(savedCopy.body()).get("revision")))));
      check(reviewed.statusCode() == 201, "copy reviewed");
      HttpResponse<String> replayed = request(port, "POST", drafts(TENANT) + "/" + sourceId + "/reuse",
          "coach-a", "s-rs-copy", JsonMini.write(Map.of("expected_revision", sourceRev, "title", "Snapshot copy")));
      Map<String, Object> replay = data(replayed.body());
      check(copyId.equals(replay.get("draft_id")), "S06 same copy");
      check(replay.get("revision").equals(data(savedCopy.body()).get("revision")), "S06 current revision");
      check(String.valueOf(replay.get("digest")).equals(String.valueOf(
          JsonMini.object(replay.get("review_receipt")).get("digest"))), "S06 receipt digest matches view");
      check(JsonMini.object(replay.get("review_receipt")).get("revision").equals(replay.get("revision")),
          "S06 receipt revision matches view");
      check("ACCEPTED".equals(replay.get("review_state")), "S06 review_state from same snapshot");
    } finally {
      server.stop();
    }
  }

  private static void denyCommit(int port, Path journal, String draftId, long revision,
                                 List<Map<String, Object>> base, String label, String hidden,
                                 String candidateId, String version, String hash) throws Exception {
    List<Map<String, Object>> next = new ArrayList<>(base);
    next.add(stepFrom(Map.of("candidate_id", candidateId, "version", version, "content_hash", hash),
        hidden, UUID.randomUUID().toString()));
    long before = lines(journal);
    HttpResponse<String> denied = save(port, "s-deny-" + label, "Deny insert draft", next, draftId, revision);
    check(denied.statusCode() == 422 && !denied.body().contains("\"data\"")
          && !denied.body().contains(hidden) && !denied.body().contains(hash),
        "S04 " + label + " " + denied.statusCode() + " " + denied.body());
    check(lines(journal) == before, "S04 " + label + " is not a write");
  }

  private static void checkDenied(int port, String token, String label) throws Exception {
    HttpResponse<String> result = request(port, "GET", SOURCES, token, null, null);
    check(result.statusCode() == 403 && !result.body().contains("\"data\"")
          && !result.body().contains(GoalProposalAdapter.CALM_HASH),
        label + " " + result.statusCode() + " " + result.body());
  }

  private static Map<String, Object> stepFrom(Map<String, Object> card, String title, String stepId) {
    Map<String, Object> source = new LinkedHashMap<>();
    source.put("candidate_id", card.get("candidate_id"));
    source.put("version", card.get("version"));
    source.put("content_hash", card.get("content_hash"));
    Map<String, Object> step = new LinkedHashMap<>();
    step.put("step_id", stepId);
    step.put("title", title);
    step.put("source", source);
    return step;
  }

  private static HttpResponse<String> save(int port, String key, String title, List<Map<String, Object>> steps,
                                           String draftId, Long revision) throws Exception {
    Map<String, Object> body = new LinkedHashMap<>();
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

  @SuppressWarnings("unchecked")
  private static String nestedSource(Map<String, Object> step, String key) {
    Object source = step.get("source");
    if (!(source instanceof Map<?, ?> map)) return "";
    Object value = ((Map<String, Object>) map).get(key);
    return value == null ? "" : String.valueOf(value);
  }
}
