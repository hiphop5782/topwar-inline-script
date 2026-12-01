package com.hacademy.datahub.top100;
import com.hacademy.datahub.service.SeasonalServerListService;
import com.hacademy.datahub.storage.AtomicJsonStorage;
import com.hacademy.datahub.storage.StorageLayout;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.ObjectNode;
import org.springframework.stereotype.Service;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.regex.Pattern;
import java.util.stream.Stream;
@Service
public class Top100ProjectionService {
    private static final Pattern SAFE_BATCH_ID =
            Pattern.compile("^[A-Za-z0-9][A-Za-z0-9._:-]{0,119}$");
    private static final ZoneId KOREA = ZoneId.of("Asia/Seoul");
    private static final long ACTIVE_7_DAYS_SECONDS = 7L * 24 * 60 * 60;
    private final AtomicJsonStorage storage;
    private final StorageLayout layout;
    private final ObjectMapper objectMapper;
    public Top100ProjectionService(AtomicJsonStorage storage,
                                   StorageLayout layout,
                                   ObjectMapper objectMapper) {
        this.storage = storage;
        this.layout = layout;
        this.objectMapper = objectMapper;
    }
    public synchronized ProjectionResult project(String batchId) throws IOException {
        String safeBatchId = validateBatchId(batchId);
        String batchBase = "top100/batches/" + safeBatchId;
        String manifestPath = batchBase + "/manifest.json";
        JsonNode storedManifest = storage.readData(manifestPath)
                .orElseThrow(() -> new IllegalArgumentException(
                        "Top100 batch does not exist: " + safeBatchId
                ));
        if (!storedManifest.isObject()) {
            throw new IOException("Top100 manifest is not a JSON object");
        }
        if (!storedManifest.path("ready").booleanValue(false)) {
            throw new IllegalStateException("Top100 batch is not ready: " + safeBatchId);
        }
        List<ObjectNode> serverRows = readServerRows(batchBase + "/servers");
        if (serverRows.isEmpty()) {
            throw new IllegalStateException("Top100 batch has no server files: " + safeBatchId);
        }
        serverRows.sort(Comparator.comparingLong(this::serverNumber));
        ArrayNode serverData = objectMapper.createArrayNode();
        ArrayNode playerData = objectMapper.createArrayNode();
        ArrayNode allianceData = objectMapper.createArrayNode();
        Set<Long> serverNumbers = new LinkedHashSet<>();
        for (ObjectNode server : serverRows) {
            long serverNumber = serverNumber(server);
            if (serverNumber <= 0) continue;
            // 배치 전송용 필드는 기존 JSON 구조에 남기지 않는다.
            server.remove(List.of(
                    "batchId",
                    "batchIndex",
                    "batchTotal",
                    "batchCompleted",
                    "uploadedAt"
            ));
            server.put("serverNumber", serverNumber);
            server.remove("serverId");
            ArrayNode players = arrayOrEmpty(server.path("playerList"));
            ArrayNode alliances = arrayOrEmpty(server.path("allianceList"));
            sortPlayers(players);
            sortAlliances(alliances);
            server.set("playerList", players);
            server.set("allianceList", alliances);
            serverNumbers.add(serverNumber);
            serverData.add(server);
            players.forEach(playerData::add);
            alliances.forEach(allianceData::add);
        }
        ArrayNode servers = objectMapper.createArrayNode();
        serverNumbers.stream().sorted().forEach(servers::add);
        ArrayNode popularServers = buildPopularServers(serverRows);
        String date = LocalDate.now(KOREA).toString();
        // 가공 파일을 덮어쓰기 전에 직전 playerData를 배치 내부에 한 번만 보존한다.
        // 이 스냅샷은 서버 이동 및 닉네임 변경 비교에 사용한다.
        String previousPlayerPath = batchBase + "/previous-playerData.json";
        if (storage.readData(previousPlayerPath).isEmpty()) {
            JsonNode previousPlayerData = storage
                    .readData("database-output/power/playerData.json")
                    .orElseGet(objectMapper::createArrayNode);
            storage.writeData(previousPlayerPath, previousPlayerData);
        }
        List<String> outputFiles = new ArrayList<>();
        write("database-output/power/playerData.json", playerData, outputFiles);
        write("database-output/power/allianceData.json", allianceData, outputFiles);
        write("database-output/power/serverData.json", serverData, outputFiles);
        // 기존 배열 소비처는 그대로 유지하고 시즌 객체 3종은 일반 발행 스케줄러가 별도 경로로 처리한다.
        write("database-output/servers/servers.json", servers, outputFiles);
        write("database-output/servers/servers-popular.json", popularServers, outputFiles);
        write("database-output/servers/servers-" + date + ".json", servers, outputFiles);
        write("database-output/servers/servers-" + date + "-popular.json",
                popularServers, outputFiles);

        // 시즌 객체의 날짜별 기록은 기존 배열 파일과 이름을 분리한다.
        JsonNode seasonalCurrent = storage.readData(SeasonalServerListService.CURRENT_PATH)
                .orElse(null);
        JsonNode seasonalPopular = storage.readData(SeasonalServerListService.POPULAR_PATH)
                .orElse(null);
        JsonNode seasonalCompact = storage.readData(SeasonalServerListService.COMPACT_PATH)
                .orElse(null);
        if (seasonalCurrent != null) {
            write("database-output/servers/servers-object-" + date + ".json",
                    seasonalCurrent, outputFiles);
        }
        if (seasonalPopular != null) {
            write("database-output/servers/servers-object-" + date + "-popular.json",
                    seasonalPopular, outputFiles);
        }
        if (seasonalCompact != null) {
            write("database-output/servers/servers-object-" + date + "-compact.json",
                    seasonalCompact, outputFiles);
        }
        ObjectNode manifest = (ObjectNode) storedManifest.deepCopy();
        Instant now = Instant.now();
        manifest.put("projected", true);
        manifest.put("projectedAt", now.toString());
        manifest.put("projectedServerCount", serverData.size());
        manifest.put("projectedPlayerCount", playerData.size());
        manifest.put("projectedAllianceCount", allianceData.size());
        ArrayNode files = objectMapper.createArrayNode();
        outputFiles.forEach(files::add);
        manifest.set("outputFiles", files);
        storage.writeData(manifestPath, manifest);
        return new ProjectionResult(
                safeBatchId,
                serverData.size(),
                playerData.size(),
                allianceData.size(),
                List.copyOf(outputFiles),
                now
        );
    }
    private List<ObjectNode> readServerRows(String relativeDirectory) throws IOException {
        Path directory = layout.data().resolve(relativeDirectory).normalize();
        if (!directory.startsWith(layout.data()) || !Files.isDirectory(directory)) {
            return List.of();
        }
        List<ObjectNode> rows = new ArrayList<>();
        try (Stream<Path> files = Files.list(directory)) {
            for (Path file : files
                    .filter(Files::isRegularFile)
                    .filter(path -> path.getFileName().toString().endsWith(".json"))
                    .sorted()
                    .toList()) {
                JsonNode value = objectMapper.readTree(file.toFile());
                if (!value.isObject()) continue;
                ObjectNode row = (ObjectNode) value.deepCopy();
                if (serverNumber(row) > 0) rows.add(row);
            }
        }
        return rows;
    }
    private ArrayNode arrayOrEmpty(JsonNode value) {
        if (!value.isArray()) return objectMapper.createArrayNode();
        return (ArrayNode) value.deepCopy();
    }
    private void sortPlayers(ArrayNode players) {
        List<JsonNode> sorted = new ArrayList<>();
        players.forEach(sorted::add);
        sorted.sort(Comparator.comparingLong(this::playerScore).reversed());
        players.removeAll();
        sorted.forEach(players::add);
    }
    private void sortAlliances(ArrayNode alliances) {
        List<JsonNode> sorted = new ArrayList<>();
        alliances.forEach(sorted::add);
        sorted.sort(Comparator.comparingLong(value -> number(value, "rank", Long.MAX_VALUE)));
        alliances.removeAll();
        sorted.forEach(alliances::add);
    }
    private ArrayNode buildPopularServers(List<ObjectNode> serverRows) {
        long nowSeconds = Instant.now().getEpochSecond();
        long activeSince = nowSeconds - ACTIVE_7_DAYS_SECONDS;
        List<ServerPopularity> popularity = new ArrayList<>();
        for (ObjectNode server : serverRows) {
            long serverNumber = serverNumber(server);
            if (serverNumber <= 0) continue;
            long activePower = 0;
            JsonNode players = server.path("playerList");
            if (players.isArray()) {
                for (JsonNode player : players) {
                    long activityAt = Math.max(
                            epochSeconds(number(player, "lastRequest", 0)),
                            epochSeconds(number(player, "lastLogin", 0))
                    );
                    boolean online = player.path("online").booleanValue(false)
                            || player.path("isOnline").booleanValue(false);
                    if (online || activityAt >= activeSince) {
                        activePower = safeAdd(activePower, playerScore(player));
                    }
                }
            }
            popularity.add(new ServerPopularity(serverNumber, activePower));
        }
        popularity.sort(
                Comparator.comparingLong(ServerPopularity::activePower).reversed()
                        .thenComparingLong(ServerPopularity::serverNumber)
        );
        ArrayNode result = objectMapper.createArrayNode();
        popularity.forEach(value -> result.add(value.serverNumber()));
        return result;
    }
    private long serverNumber(JsonNode server) {
        for (String field : new String[]{"serverNumber", "serverId", "server"}) {
            long value = number(server, field, 0);
            if (value > 0) return value;
        }
        return 0;
    }
    private long playerScore(JsonNode player) {
        for (String field : new String[]{"score", "cp", "power"}) {
            long value = number(player, field, 0);
            if (value > 0) return value;
        }
        return 0;
    }
    private long number(JsonNode node, String field, long defaultValue) {
        JsonNode value = node.get(field);
        return value != null && value.isNumber() ? value.longValue() : defaultValue;
    }
    private long epochSeconds(long value) {
        return value >= 1_000_000_000_000L ? value / 1000L : value;
    }
    private long safeAdd(long left, long right) {
        if (right <= 0) return left;
        if (Long.MAX_VALUE - left < right) return Long.MAX_VALUE;
        return left + right;
    }
    private void write(String relativePath, JsonNode value, List<String> outputFiles)
            throws IOException {
        storage.writeData(relativePath, value);
        outputFiles.add(relativePath);
    }
    private String validateBatchId(String batchId) {
        String value = batchId == null ? "" : batchId.trim();
        if (!SAFE_BATCH_ID.matcher(value).matches()) {
            throw new IllegalArgumentException("Invalid Top100 batchId");
        }
        return value;
    }
    private record ServerPopularity(long serverNumber, long activePower) {}
    public record ProjectionResult(
            String batchId,
            int serverCount,
            int playerCount,
            int allianceCount,
            List<String> outputFiles,
            Instant projectedAt
    ) {}
}
