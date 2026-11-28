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
 * Optional C19-only learning-goal and available-source context in phases_json.
 * Coverage is derived server-side. This is not semantic KDB retrieval.
 */
public final class C19GoalContext {
  public static final String SCHEMA = "c19-goal-context-v1";
  public static final String ENVELOPE = "c19_goal_context";
  public static final String CLASSIFICATION = "UNASSESSED_SYNTHETIC_FIXTURE";
  public static final String GOAL_KIND = "COACH_INTENT";
  public static final String SEMANTIC = "NOT_ESTABLISHED";
  public static final String TEMPLATE_COVERAGE = "SYNTHETIC_ONLY";
  public static final String GAP = "COACH INTENT / UNASSESSED SEMANTIC COVERAGE / SYNTHETIC FIXTURE ONLY / GOAL COVERAGE NOT ESTABLISHED";
  public static final String UNSET = "UNSET";
  public static final String PREVIEW_LABEL = "SYNTHETIC FIXTURE ONLY / NOT CLINICAL EVIDENCE";
  public static final String TEMPLATE_CALM = "CALM_ONLY";
  public static final String TEMPLATE_FOCUS = "FOCUS_ONLY";
  public static final String TEMPLATE_BOTH = "CALM_THEN_FOCUS";

  public record Context(String learningGoal, List<String> selectedIds, String fixtureTemplate,
                        String classification) {
    public Context {
      selectedIds = List.copyOf(selectedIds);
    }
  }

  private C19GoalContext() {}

  public static Context fromSelection(String learningGoal, List<String> selectedIds) {
    String goal = requireGoal(learningGoal);
    List<String> selected = canonicalize(selectedIds);
    return new Context(goal, selected, templateOf(selected), CLASSIFICATION);
  }

  public static Context parse(Object raw, List<ProposedStep> steps) {
    if (raw == null) return null;
    if (!(raw instanceof Map<?, ?> fields))
      throw new DomainException(ErrorCode.INVALID, "goal context object required");
    Set<String> allowed = Set.of("schema", "learning_goal", "selected_candidate_ids");
    for (Object key : fields.keySet()) {
      if (!allowed.contains(String.valueOf(key)))
        throw new DomainException(ErrorCode.INVALID, "unknown or injected goal context field");
    }
    if (fields.containsKey("schema") && !SCHEMA.equals(fields.get("schema")))
      throw new DomainException(ErrorCode.INVALID, "unsupported goal context schema");
    Context context;
    try {
      context = fromSelection(JsonMini.text(fields.get("learning_goal")),
          ids(fields.get("selected_candidate_ids")));
    } catch (IllegalArgumentException ex) {
      throw new DomainException(ErrorCode.INVALID, ex.getMessage());
    }
    requirePinsAllowed(context, steps);
    return context;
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

  public static Context parseForSteps(String phasesJson, List<ProposedStep> steps) {
    Object envelope = envelopeOf(phasesJson);
    if (envelope == null) return null;
    return parse(envelope, steps);
  }

  public static Context fromPhases(String phasesJson) {
    Object envelope = envelopeOf(phasesJson);
    if (!(envelope instanceof Map<?, ?> fields)) return null;
    try {
      return fromSelection(JsonMini.text(fields.get("learning_goal")),
          ids(fields.get("selected_candidate_ids")));
    } catch (RuntimeException ex) {
      return null;
    }
  }

  public static Map<String, Object> envelope(Context context) {
    Map<String, Object> json = new LinkedHashMap<>();
    json.put("schema", SCHEMA);
    json.put("learning_goal", context.learningGoal());
    json.put("selected_candidate_ids", context.selectedIds());
    return json;
  }

  public static Map<String, Object> view(Context context) {
    Map<String, Object> json = envelope(context);
    json.put("classification", context.classification());
    json.put("goal_kind", GOAL_KIND);
    json.put("semantic_coverage", SEMANTIC);
    json.put("template_coverage", TEMPLATE_COVERAGE);
    json.put("fixture_template", context.fixtureTemplate());
    json.put("gap", GAP);
    json.put("coverage_label", GAP);
    json.put("preview_label", PREVIEW_LABEL);
    json.put("test_only", true);
    return json;
  }

  public static Map<String, Object> previewView(Context context) {
    Map<String, Object> json = new LinkedHashMap<>();
    json.put("schema", SCHEMA);
    json.put("learning_goal", context.learningGoal());
    json.put("fixture_template", context.fixtureTemplate());
    json.put("coverage_label", GAP);
    json.put("preview_label", PREVIEW_LABEL);
    json.put("goal_kind", GOAL_KIND);
    json.put("semantic_coverage", SEMANTIC);
    json.put("template_coverage", TEMPLATE_COVERAGE);
    json.put("classification", CLASSIFICATION);
    json.put("test_only", true);
    return json;
  }

  public static String templateOf(List<String> selected) {
    boolean calm = selected.contains(GoalProposalAdapter.CALM_ID);
    boolean focus = selected.contains(GoalProposalAdapter.FOCUS_ID);
    if (calm && focus) return TEMPLATE_BOTH;
    if (calm) return TEMPLATE_CALM;
    if (focus) return TEMPLATE_FOCUS;
    throw new DomainException(ErrorCode.INVALID, "admitted source selection required");
  }

  private static List<String> canonicalize(List<String> raw) {
    if (raw == null || raw.isEmpty())
      throw new DomainException(ErrorCode.INVALID, "candidate ids required");
    Set<String> seen = new LinkedHashSet<>();
    for (String id : raw) {
      if (id == null || id.isBlank())
        throw new DomainException(ErrorCode.INVALID, "candidate ids required");
      if (!seen.add(id))
        throw new DomainException(ErrorCode.INVALID, "duplicate source candidate");
      if (!GoalProposalAdapter.admittedIds().contains(id))
        throw new DomainException(ErrorCode.INVALID, "unknown source candidate");
    }
    List<String> canonical = new ArrayList<>();
    for (String admitted : GoalProposalAdapter.admittedIds()) {
      if (seen.contains(admitted)) canonical.add(admitted);
    }
    if (!canonical.equals(List.copyOf(raw)))
      throw new DomainException(ErrorCode.INVALID, "source selection is not in canonical order");
    return List.copyOf(canonical);
  }

  private static void requirePinsAllowed(Context context, List<ProposedStep> steps) {
    if (steps == null) return;
    Set<String> selected = new LinkedHashSet<>(context.selectedIds());
    for (ProposedStep step : steps) {
      String candidate = step.source().candidateId();
      if (!selected.contains(candidate))
        throw new DomainException(ErrorCode.INVALID, "step pin is not in available source selection");
    }
  }

  private static String requireGoal(String learningGoal) {
    if (learningGoal == null || learningGoal.isBlank() || learningGoal.length() > 200)
      throw new DomainException(ErrorCode.INVALID, "learning goal required");
    return learningGoal.trim();
  }

  private static List<String> ids(Object value) {
    if (!(value instanceof List<?> list))
      throw new DomainException(ErrorCode.INVALID, "candidate ids required");
    List<String> ids = new ArrayList<>();
    for (Object item : list) ids.add(JsonMini.text(item));
    return ids;
  }
}
