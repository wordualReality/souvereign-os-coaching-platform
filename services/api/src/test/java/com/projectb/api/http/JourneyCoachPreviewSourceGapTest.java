package com.projectb.api.http;

import static com.projectb.api.http.JourneyPathTest.check;
import static com.projectb.api.http.JourneyPathTest.drafts;
import static com.projectb.api.http.JourneyPathTest.request;

import java.net.http.HttpResponse;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import com.projectb.api.domain.GoalProposalAdapter;
import com.projectb.api.domain.JourneyKernel.Actor;
import com.projectb.api.domain.JourneyKernel.Role;
import com.projectb.api.json.JsonMini;

/**
 * Narrow P06 gap only: withdrawn candidate and version mismatch.
 * Does not repeat JourneyCoachPreviewTest hash/owner/revision cases.
 */
public final class JourneyCoachPreviewSourceGapTest {
  private static final String TENANT = JourneyPathTest.TENANT_A;

  public static void main(String[] args) throws Exception {
    Map<String, Actor> tokens = Map.of(
        "coach-a", new Actor(TENANT, JourneyPathTest.COACH_A, Role.COACH));
    Set<String> consent = Set.of(TENANT + "|" + JourneyPathTest.CLIENT_A);
    denyPin("withdrawn", GoalProposalAdapter.WITHDRAWN_ID, "c19-withdrawn-v1",
        "c19c333333333333333333333333333333333333333333333333333333333333",
        "c19c19c1-0000-4000-8000-000000000015", tokens, consent);
    denyPin("version-mismatch", GoalProposalAdapter.CALM_ID, "c19-calm-v-not-current",
        GoalProposalAdapter.CALM_HASH, "c19c19c1-0000-4000-8000-000000000016", tokens, consent);
    System.out.println("PASS JourneyCoachPreviewSourceGapTest withdrawn=true version_mismatch=true"
        + " no_title_leak=true test_only=true");
  }

  private static void denyPin(String label, String candidateId, String version, String hash,
                              String draft, Map<String, Actor> tokens, Set<String> consent)
      throws Exception {
    Path journal = Files.createTempDirectory("arcava-c19-preview-" + label).resolve("journal.ndjson");
    UUID draftId = UUID.fromString(draft);
    String ref = candidateId + "@" + version;
    String stepsJson = "[{\"step_id\":\"step.c19.settle\",\"title\":\"Hidden settle\","
        + "\"published_version_ref\":" + JsonMini.quote(ref)
        + ",\"receipt_sha256\":" + JsonMini.quote(hash)
        + ",\"approved\":true,\"rights_granted\":true}]";
    Files.writeString(journal, "{\"op\":\"create\",\"tenant_id\":" + JsonMini.quote(TENANT)
        + ",\"subject_id\":" + JsonMini.quote(JourneyPathTest.COACH_A)
        + ",\"key\":\"pv-" + label + "-create\",\"title\":\"Hidden " + label + " draft\",\"draft_id\":"
        + JsonMini.quote(draftId.toString()) + ",\"origin\":\"C19_GOAL_DRAFT\"}\n"
        + "{\"op\":\"update\",\"tenant_id\":" + JsonMini.quote(TENANT)
        + ",\"subject_id\":" + JsonMini.quote(JourneyPathTest.COACH_A)
        + ",\"draft_id\":" + JsonMini.quote(draftId.toString())
        + ",\"expected_revision\":1,\"title\":\"Hidden " + label + " draft\",\"steps\":" + stepsJson
        + ",\"origin\":\"C19_GOAL_DRAFT\"}\n");
    JourneyHttpServer server = JourneyHttpServer.start(journal, tokens, consent);
    try {
      HttpResponse<String> denied = request(server.port(), "GET",
          drafts(TENANT) + "/" + draftId + "/client-preview?expected_revision=2",
          "coach-a", null, null);
      check(denied.statusCode() == 422 && denied.body().contains("\"error\"")
          && !denied.body().contains("\"data\"")
          && !denied.body().contains("Hidden " + label)
          && !denied.body().contains(hash),
          label + " " + denied.statusCode() + " " + denied.body());
    } finally {
      server.stop();
    }
  }
}
