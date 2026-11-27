package com.projectb.api.domain;

import java.net.URI;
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
 * Optional C19-only private coach material references stored in the existing
 * phases_json envelope. Not a PA05 assigned media link and not a KDB source.
 */
public final class C19MaterialRefs {
  public static final String SCHEMA = "c19-material-refs-v1";
  public static final String ENVELOPE = "c19_material_refs";
  public static final String LABEL = "PRIVATE COACH MATERIAL";
  public static final String RIGHTS = "SYNTHETIC TEST ONLY";
  public static final String NOT_KDB = "NOT A KDB SOURCE";
  public static final String USE = "EXTERNAL_NAVIGATION_ONLY";

  public record StepRef(String stepId, String title, String url) {}

  public record Refs(List<StepRef> steps) {
    public Refs {
      steps = List.copyOf(steps);
    }

    public StepRef forStep(String stepId) {
      for (StepRef step : steps) if (step.stepId().equals(stepId)) return step;
      return null;
    }

    public boolean hasReferences() {
      return !steps.isEmpty();
    }
  }

  private C19MaterialRefs() {}

  public static Refs parse(Object raw, List<ProposedStep> steps) {
    if (raw == null) return null;
    if (!(raw instanceof Map<?, ?> fields))
      throw new DomainException(ErrorCode.INVALID, "material refs object required");
    Set<String> allowed = Set.of("schema", "steps");
    for (Object key : fields.keySet()) {
      if (!allowed.contains(String.valueOf(key)))
        throw new DomainException(ErrorCode.INVALID, "unknown material refs field");
    }
    if (fields.containsKey("schema") && !SCHEMA.equals(fields.get("schema")))
      throw new DomainException(ErrorCode.INVALID, "unsupported material refs schema");
    Object rawSteps = fields.get("steps");
    if (!(rawSteps instanceof List<?> list))
      throw new DomainException(ErrorCode.INVALID, "material ref steps required");
    Map<String, ProposedStep> byId = new LinkedHashMap<>();
    for (ProposedStep step : steps) byId.put(step.stepId(), step);
    Set<String> seen = new LinkedHashSet<>();
    List<StepRef> refs = new ArrayList<>();
    for (Object item : list) {
      if (!(item instanceof Map<?, ?> row))
        throw new DomainException(ErrorCode.INVALID, "material ref step object required");
      Set<String> stepAllowed = Set.of("step_id", "title", "url");
      for (Object key : row.keySet()) {
        if (!stepAllowed.contains(String.valueOf(key)))
          throw new DomainException(ErrorCode.INVALID, "unknown material ref step field");
      }
      String stepId = JsonMini.text(row.get("step_id"));
      if (!seen.add(stepId)) throw new DomainException(ErrorCode.INVALID, "duplicate material ref step");
      if (!byId.containsKey(stepId))
        throw new DomainException(ErrorCode.INVALID, "foreign material ref step");
      String title;
      String url;
      try {
        title = JsonMini.text(row.get("title"));
        JourneyJournal.requireMediaTitle(title);
        url = JourneyJournal.requireMediaUrl(JsonMini.text(row.get("url")));
      } catch (IllegalArgumentException ex) {
        throw new DomainException(ErrorCode.INVALID, ex.getMessage());
      }
      refs.add(new StepRef(stepId, title, url));
    }
    List<StepRef> ordered = new ArrayList<>();
    for (ProposedStep step : steps) {
      for (StepRef ref : refs) {
        if (ref.stepId().equals(step.stepId())) ordered.add(ref);
      }
    }
    return new Refs(ordered);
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

  public static Refs parseForSteps(String phasesJson, List<ProposedStep> steps) {
    Object envelope = envelopeOf(phasesJson);
    if (envelope == null) return null;
    return parse(envelope, steps);
  }

  public static Refs fromPhases(String phasesJson) {
    if (phasesJson == null || phasesJson.isBlank()) return null;
    Object parsed;
    try { parsed = JsonMini.parse(phasesJson); }
    catch (IllegalArgumentException ex) { return null; }
    if (!(parsed instanceof List<?> list) || list.isEmpty()) return null;
    Object first = list.get(0);
    if (!(first instanceof Map<?, ?> phase)) return null;
    Object envelope = phase.get(ENVELOPE);
    if (envelope == null) return null;
    List<ProposedStep> reconstructed = new ArrayList<>();
    Object rawSteps = phase.get("steps");
    if (rawSteps instanceof List<?> steps) {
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
    }
    if (reconstructed.isEmpty()) {
      if (envelope instanceof Map<?, ?> fields && fields.get("steps") instanceof List<?> empty && empty.isEmpty())
        return new Refs(List.of());
      return null;
    }
    return parse(envelope, reconstructed);
  }

  public static Map<String, Object> envelope(Refs refs) {
    Map<String, Object> json = new LinkedHashMap<>();
    json.put("schema", SCHEMA);
    List<Map<String, Object>> steps = new ArrayList<>();
    for (StepRef step : refs.steps()) {
      Map<String, Object> row = new LinkedHashMap<>();
      row.put("step_id", step.stepId());
      row.put("title", step.title());
      row.put("url", step.url());
      steps.add(row);
    }
    json.put("steps", steps);
    return json;
  }

  public static Map<String, Object> view(Refs refs) {
    Map<String, Object> json = envelope(refs);
    json.put("label", LABEL);
    json.put("rights_state", RIGHTS);
    json.put("kdb", NOT_KDB);
    json.put("use", USE);
    json.put("test_only", true);
    return json;
  }

  public static Map<String, Object> previewView(Refs refs) {
    Map<String, Object> json = new LinkedHashMap<>();
    json.put("schema", SCHEMA);
    json.put("label", LABEL);
    json.put("rights_state", RIGHTS);
    json.put("kdb", NOT_KDB);
    json.put("use", USE);
    json.put("test_only", true);
    List<Map<String, Object>> steps = new ArrayList<>();
    for (StepRef step : refs.steps()) {
      Map<String, Object> row = new LinkedHashMap<>();
      row.put("step_id", step.stepId());
      row.put("title", step.title());
      row.put("host", hostOf(step.url()));
      steps.add(row);
    }
    json.put("steps", steps);
    return json;
  }

  public static void attachOwnedStep(Map<String, Object> json, StepRef ref) {
    if (ref == null) return;
    json.put("material_title", ref.title());
    json.put("material_url", ref.url());
    json.put("material_host", hostOf(ref.url()));
    json.put("material_label", LABEL);
  }

  public static void attachPreviewStep(Map<String, Object> json, StepRef ref) {
    if (ref == null) return;
    json.put("material_title", ref.title());
    json.put("material_host", hostOf(ref.url()));
    json.put("material_label", LABEL);
    json.put("material_rights", RIGHTS);
    json.put("material_kdb", NOT_KDB);
  }

  public static String hostOf(String url) {
    URI uri = URI.create(url);
    return uri.getHost();
  }
}
