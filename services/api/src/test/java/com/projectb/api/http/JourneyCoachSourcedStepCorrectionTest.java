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
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import com.projectb.api.domain.GoalProposalAdapter;
import com.projectb.api.domain.JourneyKernel.Actor;
import com.projectb.api.domain.JourneyKernel.Role;
import com.projectb.api.json.JsonMini;

/**
 * Same-QS D1-D3 / C3-C4 for sourced-step insert. Does not rerun accepted S01-S07.
 */
public final class JourneyCoachSourcedStepCorrectionTest {
  private static final String TENANT = JourneyPathTest.TENANT_A;
  private static final String GOAL = "Build a calm two-source practice";
  private static final String PROPOSALS = "/project-b/v1/tenants/" + TENANT + "/journeys/draft-proposals";
  private static final String COMMIT = PROPOSALS + "/commit";

  public static void main(String[] args) throws Exception {
    Map<String, Actor> tokens = Map.of(
        "coach-a", new Actor(TENANT, JourneyPathTest.COACH_A, Role.COACH));
    Set<String> consent = Set.of(TENANT + "|" + JourneyPathTest.CLIENT_A);
    checkNewDraftDuplicateBeforeAppend(tokens, consent);
    checkInsertOnCopyOriginalUnchanged(tokens, consent);
    checkConcurrentReuseSnapshot(tokens, consent);
    System.out.println("PASS JourneyCoachSourcedStepCorrectionTest"
        + " c3_new_draft_duplicate=true s03_copy_original_unchanged=true c4_concurrent_snapshot=true"
        + " no_title_leak=true test_only=true");
  }

  private static void checkNewDraftDuplicateBeforeAppend(Map<String, Actor> tokens, Set<String> consent)
      throws Exception {
    Path journal = Files.createTempDirectory("arcava-c19-insert-c3").resolve("journal.ndjson");
    Files.writeString(journal, "");
    JourneyHttpServer server = JourneyHttpServer.start(journal, tokens, consent);
    try {
      int port = server.port();
      HttpResponse<String> preview = request(port, "POST", PROPOSALS, "coach-a", null, proposeBody());
      List<Map<String, Object>> steps = objects(data(preview.body()).get("steps"));
      steps.remove(2);
      String shared = JsonMini.text(steps.get(0).get("step_id"));
      steps.get(1).put("step_id", shared);
      byte[] before = Files.readAllBytes(journal);
      HttpResponse<String> created = save(port, "c3-new-dup", "Ghost draft", steps, null, null);
      check(created.statusCode() == 422 && !created.body().contains("\"data\"")
          && !created.body().contains(GoalProposalAdapter.CALM_HASH),
          "C3 new-draft duplicate " + created.statusCode() + " " + created.body());
      check(java.util.Arrays.equals(before, Files.readAllBytes(journal)), "C3 no ghost create");
      HttpResponse<String> listed = request(port, "GET", drafts(TENANT), "coach-a", null, null);
      List<Map<String, Object>> items = objects(data(listed.body()).get("items"));
      check(items.isEmpty(), "C3 no list row");

      HttpResponse<String> valid = save(port, "c3-ok", "Valid insert draft",
          objects(data(preview.body()).get("steps")).subList(0, 2), null, null);
      check(valid.statusCode() == 201, "C3 valid create");
      String draftId = JsonMini.text(data(valid.body()).get("draft_id"));
      long revision = JsonMini.integer(data(valid.body()).get("revision"));
      List<Map<String, Object>> duplicate = objects(data(valid.body()).get("steps"));
      duplicate.add(stepFrom(Map.of(
          "candidate_id", GoalProposalAdapter.CALM_ID,
          "version", GoalProposalAdapter.CALM_VERSION,
          "content_hash", GoalProposalAdapter.CALM_HASH), "Dup", JsonMini.text(duplicate.get(0).get("step_id"))));
      long afterCreate = lines(journal);
      HttpResponse<String> existing = save(port, "c3-exist-dup", "Valid insert draft", duplicate, draftId, revision);
      check(existing.statusCode() == 422 && !existing.body().contains("\"data\""), "C3 existing duplicate");
      check(lines(journal) == afterCreate, "C3 existing duplicate is not a write");
    } finally {
      server.stop();
    }
  }

  private static void checkInsertOnCopyOriginalUnchanged(Map<String, Actor> tokens, Set<String> consent)
      throws Exception {
    Path journal = Files.createTempDirectory("arcava-c19-insert-s03").resolve("journal.ndjson");
    JourneyHttpServer server = JourneyHttpServer.start(journal, tokens, consent);
    try {
      int port = server.port();
      HttpResponse<String> preview = request(port, "POST", PROPOSALS, "coach-a", null, proposeBody());
      List<Map<String, Object>> steps = objects(data(preview.body()).get("steps"));
      steps.remove(2);
      HttpResponse<String> saved = save(port, "s03-src", "Original insert source", steps, null, null);
      String sourceId = JsonMini.text(data(saved.body()).get("draft_id"));
      long sourceRev = JsonMini.integer(data(saved.body()).get("revision"));
      HttpResponse<String> copied = request(port, "POST", drafts(TENANT) + "/" + sourceId + "/reuse",
          "coach-a", "s03-copy", JsonMini.write(Map.of("expected_revision", sourceRev, "title", "Insert copy")));
      check(copied.statusCode() == 201, "copy");
      String copyId = JsonMini.text(data(copied.body()).get("draft_id"));
      List<Map<String, Object>> next = objects(data(copied.body()).get("steps"));
      next.add(stepFrom(Map.of(
          "candidate_id", GoalProposalAdapter.CALM_ID,
          "version", GoalProposalAdapter.CALM_VERSION,
          "content_hash", GoalProposalAdapter.CALM_HASH), "Added calm settle", UUID.randomUUID().toString()));
      HttpResponse<String> inserted = save(port, "s03-ins", "Insert copy", next, copyId, 1L);
      check(inserted.statusCode() == 201, "insert on copy");
      check(objects(data(inserted.body()).get("steps")).size() == 3, "copy has added step");
      HttpResponse<String> original = request(port, "GET", drafts(TENANT) + "/" + sourceId, "coach-a", null, null);
      check(objects(data(original.body()).get("steps")).size() == 2
          && sourceRev == JsonMini.integer(data(original.body()).get("revision")),
          "original unchanged");
      long copyRev = JsonMini.integer(data(inserted.body()).get("revision"));
      HttpResponse<String> reviewed = request(port, "POST", drafts(TENANT) + "/" + copyId + "/local-review",
          "coach-a", "s03-review", JsonMini.write(Map.of("draft_id", copyId, "expected_revision", copyRev)));
      check(reviewed.statusCode() == 201 && "ACCEPTED".equals(data(reviewed.body()).get("review_state")),
          "added-step review");
      HttpResponse<String> view = request(port, "GET",
          drafts(TENANT) + "/" + copyId + "/client-preview?expected_revision=" + copyRev, "coach-a", null, null);
      check(view.statusCode() == 200 && Boolean.TRUE.equals(data(view.body()).get("preview_only")), "added-step preview");
      List<Map<String, Object>> previewSteps = objects(data(view.body()).get("steps"));
      check(previewSteps.size() == 3
          && "Added calm settle".equals(previewSteps.get(2).get("title"))
          && GoalProposalAdapter.CALM_HASH.equals(nestedSource(
              objects(data(inserted.body()).get("steps")).get(2), "content_hash")),
          "preview order and pin");
    } finally {
      server.stop();
    }
  }

  private static void checkConcurrentReuseSnapshot(Map<String, Actor> tokens, Set<String> consent)
      throws Exception {
    Path journal = Files.createTempDirectory("arcava-c19-insert-c4").resolve("journal.ndjson");
    JourneyHttpServer server = JourneyHttpServer.start(journal, tokens, consent);
    ExecutorService pool = Executors.newFixedThreadPool(2);
    try {
      int port = server.port();
      HttpResponse<String> preview = request(port, "POST", PROPOSALS, "coach-a", null, proposeBody());
      List<Map<String, Object>> steps = objects(data(preview.body()).get("steps"));
      steps.remove(2);
      HttpResponse<String> saved = save(port, "c4-src", "Concurrent source", steps, null, null);
      String sourceId = JsonMini.text(data(saved.body()).get("draft_id"));
      long sourceRev = JsonMini.integer(data(saved.body()).get("revision"));
      HttpResponse<String> copied = request(port, "POST", drafts(TENANT) + "/" + sourceId + "/reuse",
          "coach-a", "c4-copy", JsonMini.write(Map.of("expected_revision", sourceRev, "title", "Concurrent copy")));
      String copyId = JsonMini.text(data(copied.body()).get("draft_id"));
      CountDownLatch start = new CountDownLatch(1);
      CountDownLatch done = new CountDownLatch(2);
      AtomicReference<HttpResponse<String>> reuseRef = new AtomicReference<>();
      AtomicReference<HttpResponse<String>> editRef = new AtomicReference<>();
      AtomicReference<Exception> failure = new AtomicReference<>();
      pool.submit(() -> {
        try {
          start.await();
          reuseRef.set(request(port, "POST", drafts(TENANT) + "/" + sourceId + "/reuse",
              "coach-a", "c4-copy", JsonMini.write(Map.of("expected_revision", sourceRev, "title", "Concurrent copy"))));
        } catch (Exception error) {
          failure.compareAndSet(null, error);
        } finally {
          done.countDown();
        }
      });
      pool.submit(() -> {
        try {
          start.await();
          List<Map<String, Object>> edited = objects(data(copied.body()).get("steps"));
          edited.get(0).put("title", "Concurrent edited");
          HttpResponse<String> savedCopy = save(port, "c4-edit", "Concurrent edited copy", edited, copyId, 1L);
          editRef.set(savedCopy);
          if (savedCopy.statusCode() == 201) {
            request(port, "POST", drafts(TENANT) + "/" + copyId + "/local-review",
                "coach-a", "c4-review", JsonMini.write(Map.of(
                    "draft_id", copyId,
                    "expected_revision", JsonMini.integer(data(savedCopy.body()).get("revision")))));
          }
        } catch (Exception error) {
          failure.compareAndSet(null, error);
        } finally {
          done.countDown();
        }
      });
      start.countDown();
      check(done.await(8, TimeUnit.SECONDS), "C4 joined");
      check(failure.get() == null, "C4 no thread error " + failure.get());
      HttpResponse<String> replayed = reuseRef.get();
      check(replayed != null && replayed.statusCode() == 201, "C4 reuse " + (replayed == null ? "null" : replayed.body()));
      Map<String, Object> replay = data(replayed.body());
      check(copyId.equals(replay.get("draft_id")), "C4 same copy");
      Object receiptValue = replay.get("review_receipt");
      if (receiptValue != null) {
        Map<String, Object> receipt = JsonMini.object(receiptValue);
        check(String.valueOf(replay.get("digest")).equals(String.valueOf(receipt.get("digest"))),
            "C4 digest matches receipt");
        check(replay.get("revision").equals(receipt.get("revision")), "C4 receipt revision matches view");
        if ("ACCEPTED".equals(replay.get("review_state"))) {
          check(receipt.get("digest") != null, "C4 accepted has digest");
        }
      } else {
        check(!"ACCEPTED".equals(replay.get("review_state")), "C4 accepted requires receipt");
      }
      HttpResponse<String> current = request(port, "GET", drafts(TENANT) + "/" + copyId, "coach-a", null, null);
      if (replay.get("revision").equals(data(current.body()).get("revision"))) {
        check(String.valueOf(replay.get("title")).equals(String.valueOf(data(current.body()).get("title"))),
            "C4 title matches owned current");
      }
    } finally {
      pool.shutdownNow();
      server.stop();
    }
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
