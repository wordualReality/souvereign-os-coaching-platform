package com.projectb.api.domain;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import com.projectb.api.domain.GoalProposalAdapter.ProposedStep;
import com.projectb.api.domain.JourneyKernel.DomainException;
import com.projectb.api.domain.JourneyKernel.ErrorCode;
import com.projectb.api.json.JsonMini;

/**
 * Optional C19-only planning metadata stored in the existing phases_json envelope.
 * Not a generic Step/PA05 field and not a live KDB duration.
 */
public final class C19TimePlan {
  public static final String SCHEMA = "c19-time-plan-v1";
  public static final String ENVELOPE = "c19_time_plan";
  public static final String FIXTURE = "FIXTURE_ESTIMATE";
  public static final String COACH = "COACH_ESTIMATE";
  public static final String UNKNOWN = "UNKNOWN";
  public static final long MIN_MINUTES = 1;
  public static final long MAX_MINUTES = 10080;
  public static final long CALM_FIXTURE_MINUTES = 5;
  public static final long FOCUS_FIXTURE_MINUTES = 10;

  public record StepPlan(String stepId, Long minutes, String provenance) {}

  public record Plan(Long budgetMinutes, List<StepPlan> steps) {
    public Plan {
      steps = List.copyOf(steps);
    }

    public StepPlan forStep(String stepId) {
      for (StepPlan step : steps) if (step.stepId().equals(stepId)) return step;
      return null;
    }
  }

  private C19TimePlan() {}

  public static long fixtureMinutes(String candidateId) {
    if (GoalProposalAdapter.FOCUS_ID.equals(candidateId)) return FOCUS_FIXTURE_MINUTES;
    return CALM_FIXTURE_MINUTES;
  }

  public static Plan fixturePlan(List<ProposedStep> steps) {
    List<StepPlan> planned = new ArrayList<>();
    for (ProposedStep step : steps) {
      planned.add(new StepPlan(step.stepId(), fixtureMinutes(step.source().candidateId()), FIXTURE));
    }
    return new Plan(null, planned);
  }

  public static Plan parse(Object raw, List<ProposedStep> steps) {
    if (raw == null) return null;
    if (!(raw instanceof Map<?, ?> fields))
      throw new DomainException(ErrorCode.INVALID, "time plan object required");
    Set<String> allowed = Set.of("schema", "budget_minutes", "steps");
    for (Object key : fields.keySet()) {
      if (!allowed.contains(String.valueOf(key)))
        throw new DomainException(ErrorCode.INVALID, "unknown time plan field");
    }
    if (fields.containsKey("schema") && !SCHEMA.equals(fields.get("schema")))
      throw new DomainException(ErrorCode.INVALID, "unsupported time plan schema");
    Long budget = optionalMinutes(fields.get("budget_minutes"), true);
    Object rawSteps = fields.get("steps");
    if (!(rawSteps instanceof List<?> list) || list.isEmpty())
      throw new DomainException(ErrorCode.INVALID, "time plan steps required");
    Map<String, ProposedStep> byId = new LinkedHashMap<>();
    for (ProposedStep step : steps) byId.put(step.stepId(), step);
    Set<String> seen = new LinkedHashSet<>();
    List<StepPlan> planned = new ArrayList<>();
    for (Object item : list) {
      if (!(item instanceof Map<?, ?> row))
        throw new DomainException(ErrorCode.INVALID, "time plan step object required");
      Set<String> stepAllowed = Set.of("step_id", "minutes", "provenance");
      for (Object key : row.keySet()) {
        if (!stepAllowed.contains(String.valueOf(key)))
          throw new DomainException(ErrorCode.INVALID, "unknown time plan step field");
      }
      String stepId = JsonMini.text(row.get("step_id"));
      if (!seen.add(stepId)) throw new DomainException(ErrorCode.INVALID, "duplicate time plan step");
      ProposedStep draftStep = byId.get(stepId);
      if (draftStep == null) throw new DomainException(ErrorCode.INVALID, "foreign time plan step");
      String provenance = JsonMini.text(row.get("provenance"));
      Long minutes = row.containsKey("minutes") ? optionalMinutes(row.get("minutes"), false) : null;
      planned.add(validateStep(draftStep, minutes, provenance));
    }
    if (seen.size() != steps.size())
      throw new DomainException(ErrorCode.INVALID, "time plan must cover every step");
    List<StepPlan> ordered = new ArrayList<>();
    for (ProposedStep step : steps) {
      for (StepPlan plan : planned) {
        if (plan.stepId().equals(step.stepId())) ordered.add(plan);
      }
    }
    return new Plan(budget, ordered);
  }

  public static boolean containsEnvelope(String phasesJson) {
    if (phasesJson == null || phasesJson.isBlank()) return false;
    try { return findEnvelope(JsonMini.parse(phasesJson)); }
    catch (IllegalArgumentException ex) { return false; }
  }

  private static boolean findEnvelope(Object value) {
    if (value instanceof Map<?, ?> map) {
      if (map.containsKey(ENVELOPE)) return true;
      for (Object nested : map.values()) {
        if (findEnvelope(nested)) return true;
      }
    } else if (value instanceof List<?> list) {
      for (Object nested : list) {
        if (findEnvelope(nested)) return true;
      }
    }
    return false;
  }

  public static Object envelopeOf(String phasesJson) {
    if (phasesJson == null || phasesJson.isBlank()) return null;
    Object parsed;
    try { parsed = JsonMini.parse(phasesJson); }
    catch (IllegalArgumentException ex) { return null; }
    if (!(parsed instanceof List<?> list) || list.isEmpty()) return null;
    Object first = list.get(0);
    if (!(first instanceof Map<?, ?> phase)) return null;
    return phase.get(ENVELOPE);
  }

  public static Plan parseForSteps(String phasesJson, List<ProposedStep> steps) {
    Object envelope = envelopeOf(phasesJson);
    if (envelope == null) return null;
    return parse(envelope, steps);
  }

  public static Plan fromPhases(String phasesJson) {
    if (phasesJson == null || phasesJson.isBlank()) return null;
    Object parsed = JsonMini.parse(phasesJson);
    if (!(parsed instanceof List<?> list) || list.isEmpty()) return null;
    Object first = list.get(0);
    if (!(first instanceof Map<?, ?> phase)) return null;
    Object envelope = phase.get(ENVELOPE);
    if (envelope == null) return null;
    List<ProposedStep> reconstructed = new ArrayList<>();
    Object rawSteps = phase.get("steps");
    if (!(rawSteps instanceof List<?> steps)) return null;
    for (Object item : steps) {
      if (!(item instanceof Map<?, ?> row)) continue;
      Object sourceValue = row.get("source_ref");
      if (!(sourceValue instanceof Map<?, ?> source)) continue;
      GoalProposalAdapter.Candidate candidate = new GoalProposalAdapter.Candidate(
          String.valueOf(source.get("candidate_id")),
          String.valueOf(source.get("version")),
          String.valueOf(source.get("content_hash")),
          "", "", true, "", "");
      reconstructed.add(new ProposedStep(String.valueOf(row.get("step_id")),
          String.valueOf(row.get("title")), reconstructed.size() + 1, candidate));
    }
    if (reconstructed.isEmpty()) return null;
    return parse(envelope, reconstructed);
  }

  public static Map<String, Object> envelope(Plan plan) {
    Map<String, Object> json = new LinkedHashMap<>();
    json.put("schema", SCHEMA);
    if (plan.budgetMinutes() != null) json.put("budget_minutes", plan.budgetMinutes());
    List<Map<String, Object>> steps = new ArrayList<>();
    for (StepPlan step : plan.steps()) {
      Map<String, Object> row = new LinkedHashMap<>();
      row.put("step_id", step.stepId());
      row.put("provenance", step.provenance());
      if (step.minutes() != null) row.put("minutes", step.minutes());
      steps.add(row);
    }
    json.put("steps", steps);
    return json;
  }

  public static Map<String, Object> summary(Plan plan) {
    long known = 0;
    int unknown = 0;
    for (StepPlan step : plan.steps()) {
      if (UNKNOWN.equals(step.provenance()) || step.minutes() == null) unknown++;
      else known += step.minutes();
    }
    boolean complete = unknown == 0;
    Long budget = plan.budgetMinutes();
    boolean exceeds = budget != null && known > budget;
    String status;
    if (budget == null) status = "UNSET";
    else if (exceeds) status = "EXCEEDS";
    else if (!complete) status = "INCOMPLETE";
    else if (known == budget) status = "EXACT";
    else status = "REMAINING";
    Map<String, Object> json = new LinkedHashMap<>();
    json.put("known_minutes", known);
    json.put("unknown_count", (long) unknown);
    json.put("complete", complete);
    json.put("exceeds", exceeds);
    json.put("status", status);
    if (budget != null) json.put("budget_minutes", budget);
    if (budget != null && known <= budget) json.put("remaining_minutes", budget - known);
    if (exceeds) json.put("overrun_minutes", known - budget);
    json.put("test_only", true);
    return json;
  }

  public static Map<String, Object> view(Plan plan) {
    Map<String, Object> json = envelope(plan);
    json.put("summary", summary(plan));
    json.put("test_only", true);
    return json;
  }

  public static void attachStep(Map<String, Object> json, StepPlan plan) {
    if (plan == null) return;
    json.put("provenance", plan.provenance());
    if (plan.minutes() != null) json.put("minutes", plan.minutes());
  }

  private static StepPlan validateStep(ProposedStep draftStep, Long minutes, String provenance) {
    if (!FIXTURE.equals(provenance) && !COACH.equals(provenance) && !UNKNOWN.equals(provenance))
      throw new DomainException(ErrorCode.INVALID, "unknown duration provenance");
    if (UNKNOWN.equals(provenance)) {
      if (minutes != null) throw new DomainException(ErrorCode.INVALID, "unknown duration must omit minutes");
      return new StepPlan(draftStep.stepId(), null, UNKNOWN);
    }
    if (minutes == null) throw new DomainException(ErrorCode.INVALID, "duration minutes required");
    if (FIXTURE.equals(provenance)
        && minutes != fixtureMinutes(draftStep.source().candidateId()))
      throw new DomainException(ErrorCode.INVALID, "fixture estimate does not match the synthetic default");
    return new StepPlan(draftStep.stepId(), minutes, provenance);
  }

  private static Long optionalMinutes(Object value, boolean budget) {
    if (value == null) return null;
    long minutes;
    try {
      minutes = JsonMini.integer(value);
    } catch (IllegalArgumentException ex) {
      throw new DomainException(ErrorCode.INVALID, budget ? "budget minutes invalid" : "duration minutes invalid");
    }
    if (minutes < MIN_MINUTES || minutes > MAX_MINUTES)
      throw new DomainException(ErrorCode.INVALID, budget ? "budget minutes out of bounds" : "duration minutes out of bounds");
    return minutes;
  }
}
