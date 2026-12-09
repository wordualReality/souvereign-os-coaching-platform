package com.projectb.api.arcava.repositories;

import com.projectb.api.arcava.domain.TenantLifecycleModel;
import com.projectb.api.arcava.domain.TenantLifecycleModel.ActorId;
import com.projectb.api.arcava.domain.TenantLifecycleModel.Command;
import com.projectb.api.arcava.domain.TenantLifecycleModel.CommandKey;
import com.projectb.api.arcava.domain.TenantLifecycleModel.Conflict;
import com.projectb.api.arcava.domain.TenantLifecycleModel.ErrorCode;
import com.projectb.api.arcava.domain.TenantLifecycleModel.Fault;
import com.projectb.api.arcava.domain.TenantLifecycleModel.Receipt;
import com.projectb.api.arcava.domain.TenantLifecycleModel.Snapshot;
import com.projectb.api.arcava.domain.TenantModel.TenantId;
import com.projectb.api.arcava.domain.TenantModel.TenantState;
import com.projectb.api.json.JsonMini;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.channels.FileChannel;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * Disposable local lifecycle journal. Not the client JourneyJournal and not SQL.
 */
public final class TenantLifecycleRepository {
  @FunctionalInterface public interface JournalCommit {
    void commit(Path path, String line) throws IOException;
  }

  private final Path path;
  private final JournalCommit sink;
  private final Map<UUID, Snapshot> byId = new LinkedHashMap<>();
  private final Map<String, UUID> bySlug = new LinkedHashMap<>();
  private final Map<String, Receipt> byKey = new LinkedHashMap<>();
  private final AtomicInteger observations = new AtomicInteger();

  private TenantLifecycleRepository(Path path, JournalCommit sink) {
    this.path = path;
    this.sink = sink;
  }

  public static TenantLifecycleRepository open(Path path) throws IOException {
    return open(path, DurableCommit.INSTANCE);
  }

  public static TenantLifecycleRepository open(Path path, JournalCommit sink) throws IOException {
    Objects.requireNonNull(path);
    Objects.requireNonNull(sink);
    Path parent = path.getParent();
    if (parent != null) Files.createDirectories(parent);
    discardUncommittedTail(path);
    TenantLifecycleRepository repo = new TenantLifecycleRepository(path, sink);
    if (Files.exists(path)) {
      for (String line : Files.readAllLines(path, StandardCharsets.UTF_8)) {
        if (line.isBlank()) continue;
        try { repo.apply(line); }
        catch (RuntimeException malformed) {
          throw new Fault(ErrorCode.CORRUPT, "journal failed closed");
        }
      }
    }
    return repo;
  }

  public int observations() { return observations.get(); }

  public synchronized Receipt existing(CommandKey key) {
    return key == null ? null : byKey.get(key.value());
  }

  public synchronized Snapshot find(TenantId tenantId) {
    return tenantId == null ? null : byId.get(tenantId.value());
  }

  public synchronized Snapshot require(TenantId tenantId) {
    observations.incrementAndGet();
    Snapshot snapshot = tenantId == null ? null : byId.get(tenantId.value());
    if (snapshot == null) throw new Fault(ErrorCode.NOT_FOUND, "tenant not found");
    return snapshot;
  }

  public synchronized Receipt commit(CommandKey key, String digest, TenantId tenantId, String slug,
                                     String displayName, Command command, TenantState state, long revision,
                                     ActorId actor, String decisionRef, String policyRef, Instant at) {
    Receipt existing = existing(key);
    if (existing != null) {
      if (!existing.commandDigest().equals(digest) || existing.command() != command
          || !existing.slug().equals(slug))
        throw new Conflict(ErrorCode.REPLAY_CONFLICT, "divergent replay");
      return existing;
    }
    TenantLifecycleModel.requireDisplayName(displayName);
    String expectedDigest = TenantLifecycleModel.commandDigest(command, actor,
        command == Command.CREATE ? null : tenantId, slug, displayName,
        command == Command.CREATE ? 0L : revision - 1L, key);
    if (!expectedDigest.equals(digest)) throw new Fault(ErrorCode.CORRUPT, "journal failed closed");
    if (command == Command.CREATE) {
      if (state != TenantState.PROVISIONING || revision != 1L) throw corrupt();
      if (bySlug.containsKey(slug)) throw new Conflict(ErrorCode.DUPLICATE_SLUG, "duplicate slug");
      if (byId.containsKey(tenantId.value())) throw new Conflict(ErrorCode.DUPLICATE_SLUG, "duplicate identity");
    } else {
      Snapshot current = byId.get(tenantId.value());
      if (current == null) throw new Fault(ErrorCode.NOT_FOUND, "tenant not found");
      if (current.revision() != revision - 1) throw new Conflict(ErrorCode.STALE_REVISION, "stale revision");
      if (slug != null && !current.slug().equals(slug)) throw new Fault(ErrorCode.NOT_FOUND, "tenant not found");
      if (!current.displayName().equals(displayName)) throw new Fault(ErrorCode.CORRUPT, "journal failed closed");
      TenantState expected = TenantLifecycleModel.requireTransition(current.state(), command);
      if (state != expected) throw new Conflict(ErrorCode.INVALID_TRANSITION, "invalid transition");
    }
    Receipt receipt = new Receipt(tenantId, slug, state, revision, actor, command, decisionRef, policyRef,
        digest, key, at);
    Map<String, Object> body = new LinkedHashMap<>();
    body.put("key", key.value());
    body.put("digest", digest);
    body.put("tenant_id", tenantId.value().toString());
    body.put("slug", slug);
    body.put("display_name", displayName);
    body.put("command", command.name());
    body.put("state", state.name());
    body.put("revision", revision);
    body.put("actor", actor.value().toString());
    body.put("decision_ref", decisionRef);
    body.put("policy_ref", policyRef);
    body.put("at", at.toString());
    String line = JsonMini.write(body);
    try { commitLine(line); }
    catch (IOException io) { throw new Fault(ErrorCode.UNAVAILABLE, "journal unavailable"); }
    return receipt;
  }

  private void commitLine(String line) throws IOException {
    if (line.indexOf('\n') >= 0 || line.indexOf('\r') >= 0) throw new IOException("journal record must be one line");
    Prepared prepared = prepare(line);
    sink.commit(path, line);
    install(prepared);
  }

  private void apply(String line) {
    install(prepare(line));
  }

  private Prepared prepare(String line) {
    Map<String, Object> record = JsonMini.object(JsonMini.parse(line));
    CommandKey key = new CommandKey(JsonMini.text(record.get("key")));
    String digest = JsonMini.text(record.get("digest"));
    TenantId tenantId = TenantId.parse(JsonMini.text(record.get("tenant_id")));
    String slug = TenantLifecycleModel.requireSlug(JsonMini.text(record.get("slug")));
    String displayName = TenantLifecycleModel.requireDisplayName(JsonMini.text(record.get("display_name")));
    Command command = Command.valueOf(JsonMini.text(record.get("command")));
    TenantState state = TenantState.valueOf(JsonMini.text(record.get("state")));
    long revision = JsonMini.integer(record.get("revision"));
    ActorId actor = new ActorId(UUID.fromString(JsonMini.text(record.get("actor"))));
    String decisionRef = JsonMini.text(record.get("decision_ref"));
    String policyRef = JsonMini.text(record.get("policy_ref"));
    Instant at = Instant.parse(JsonMini.text(record.get("at")));
    if (byKey.containsKey(key.value())) throw corrupt();
    UUID slugOwner = bySlug.get(slug);
    Snapshot previous = byId.get(tenantId.value());
    String expectedDigest = TenantLifecycleModel.commandDigest(command, actor,
        command == Command.CREATE ? null : tenantId, slug, displayName,
        command == Command.CREATE ? 0L : revision - 1L, key);
    if (!expectedDigest.equals(digest)) throw corrupt();
    if (command == Command.CREATE) {
      if (previous != null || slugOwner != null) throw corrupt();
      if (state != TenantState.PROVISIONING || revision != 1L) throw corrupt();
    } else {
      if (previous == null) throw corrupt();
      if (slugOwner != null && !slugOwner.equals(tenantId.value())) throw corrupt();
      if (!previous.slug().equals(slug) || !previous.displayName().equals(displayName)) throw corrupt();
      if (previous.revision() + 1L != revision) throw corrupt();
      TenantState expected = TenantLifecycleModel.requireTransition(previous.state(), command);
      if (state != expected) throw corrupt();
    }
    Receipt receipt = new Receipt(tenantId, slug, state, revision, actor, command, decisionRef, policyRef,
        digest, key, at);
    Instant created = previous == null ? at : previous.createdAt();
    Snapshot snapshot = new Snapshot(tenantId, slug, displayName, state, revision, actor, decisionRef,
        policyRef, created, at);
    return new Prepared(key, slug, tenantId, receipt, snapshot);
  }

  private void install(Prepared prepared) {
    byId.put(prepared.tenantId.value(), prepared.snapshot);
    bySlug.put(prepared.slug, prepared.tenantId.value());
    byKey.put(prepared.key.value(), prepared.receipt);
  }

  private record Prepared(CommandKey key, String slug, TenantId tenantId, Receipt receipt, Snapshot snapshot) {}

  private static Fault corrupt() {
    return new Fault(ErrorCode.CORRUPT, "journal failed closed");
  }

  private static void discardUncommittedTail(Path path) throws IOException {
    if (!Files.exists(path) || Files.isDirectory(path)) return;
    byte[] bytes = Files.readAllBytes(path);
    if (bytes.length == 0 || bytes[bytes.length - 1] == '\n') return;
    int end = bytes.length - 1;
    while (end >= 0 && bytes[end] != '\n') end--;
    try (FileChannel channel = FileChannel.open(path, StandardOpenOption.WRITE)) {
      channel.truncate(end + 1L);
      channel.force(true);
    }
  }

  static final class DurableCommit implements JournalCommit {
    static final DurableCommit INSTANCE = new DurableCommit();
    public void commit(Path path, String line) throws IOException {
      byte[] payload = (line + "\n").getBytes(StandardCharsets.UTF_8);
      long committed = Files.exists(path) && !Files.isDirectory(path) ? Files.size(path) : 0L;
      try (FileChannel channel = FileChannel.open(path, StandardOpenOption.CREATE, StandardOpenOption.WRITE,
          StandardOpenOption.DSYNC)) {
        try {
          channel.position(committed);
          ByteBuffer buffer = ByteBuffer.wrap(payload);
          while (buffer.hasRemaining()) {
            int wrote = channel.write(buffer);
            if (wrote <= 0) throw new IOException("journal short write");
          }
          channel.force(true);
          if (channel.size() != committed + payload.length) throw new IOException("journal partial commit");
        } catch (IOException ex) {
          channel.truncate(committed);
          channel.force(true);
          throw ex;
        }
      }
    }
  }
}
