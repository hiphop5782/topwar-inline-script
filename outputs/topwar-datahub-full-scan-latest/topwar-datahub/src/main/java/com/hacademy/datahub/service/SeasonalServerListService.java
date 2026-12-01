package com.hacademy.datahub.service;

import com.hacademy.datahub.error.InvalidServerListException;
import com.hacademy.datahub.publish.DirtyRegistry;
import com.hacademy.datahub.storage.AtomicJsonStorage;
import org.springframework.stereotype.Service;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.ObjectNode;

import java.io.IOException;
import java.util.LinkedHashSet;
import java.util.Set;

@Service
public class SeasonalServerListService {
    public static final String DATASET_CURRENT = "seasonal-server-list-current";
    public static final String DATASET_POPULAR = "seasonal-server-list-popular";
    public static final String DATASET_COMPACT = "seasonal-server-list-compact";

    public static final String CURRENT_PATH = "server-lists/servers-object.json";
    public static final String POPULAR_PATH = "server-lists/servers-object-popular.json";
    public static final String COMPACT_PATH = "server-lists/servers-object-compact.json";

    private final AtomicJsonStorage storage;
    private final DirtyRegistry dirtyRegistry;
    private final ObjectMapper objectMapper;

    public SeasonalServerListService(AtomicJsonStorage storage,
                                     DirtyRegistry dirtyRegistry,
                                     ObjectMapper objectMapper) {
        this.storage = storage;
        this.dirtyRegistry = dirtyRegistry;
        this.objectMapper = objectMapper;
    }

    public synchronized int replace(JsonNode payload) throws IOException {
        ValidationResult result = validate(payload);
        String path = result.popular() ? POPULAR_PATH : CURRENT_PATH;
        String dataset = result.popular() ? DATASET_POPULAR : DATASET_CURRENT;

        storage.writeData(path, payload);
        dirtyRegistry.mark(dataset);
        if (!result.popular()) {
            storage.writeData(COMPACT_PATH, compact(payload));
            dirtyRegistry.mark(DATASET_COMPACT);
        }
        return result.allServers().size();
    }

    // 실제 시즌 키가 다른 경우 application.yml 또는 환경변수로 변경한다.
    @org.springframework.beans.factory.annotation.Value("${topwar.quick-reward-dispatch.target-season-keys:season5,s5,5,시즌5,champion,championseason,챔피언,챔피언시즌}")
    private String quickRewardSeasonKeys = "season5,s5,5,시즌5,champion,championseason,챔피언,챔피언시즌";

    private String normalizeSeasonKey(String key) {
        return key.toLowerCase(java.util.Locale.ROOT).replaceAll("[\\s_-]+", "");
    }

    /** 풀스캔은 시즌/지도 제외 필터가 아닌 원본 전체 서버 목록을 사용한다. */
    public synchronized java.util.List<Long> readFullScanServerIds() throws IOException {
        JsonNode source = storage.readData(CURRENT_PATH).orElse(null);
        if (source == null) return java.util.List.of();
        JsonNode ids = source.path("allServers");
        if (!ids.isArray()) throw new IllegalArgumentException("current.allServers must be an array");
        java.util.TreeSet<Long> result = new java.util.TreeSet<>();
        for (JsonNode id : ids) {
            if (!id.isIntegralNumber() || !id.canConvertToLong() || id.longValue() <= 0)
                throw new IllegalArgumentException("current.allServers contains an invalid server ID");
            result.add(id.longValue());
        }
        return java.util.List.copyOf(result);
    }

    /** 기존 compact 파일에도 적용되는 빠른보상 전용 목록. */
    public synchronized java.util.List<Long> readQuickRewardServerIds() throws IOException {
        JsonNode source = storage.readData(COMPACT_PATH).orElse(null);
        if (source == null) return java.util.List.of();
        return java.util.List.copyOf(quickRewardIds(source));
    }

    private Set<Long> quickRewardIds(JsonNode source) {
        Set<String> keys = new LinkedHashSet<>();
        for (String key : quickRewardSeasonKeys.split(",")) keys.add(normalizeSeasonKey(key));
        Set<Long> allowed = serverIds(source.path("mapServerIds"), "compact.mapServerIds");
        Set<Long> result = new java.util.TreeSet<>();
        source.path("seasons").properties().forEach(entry -> {
            if (keys.contains(normalizeSeasonKey(entry.getKey()))) {
                result.addAll(serverIds(entry.getValue().path("groups").path("normal"),
                        entry.getKey() + ".groups.normal"));
            }
        });
        result.retainAll(allowed);
        return result;
    }

    private ObjectNode compact(JsonNode payload) {
        ObjectNode result = (ObjectNode) payload.deepCopy();
        result.put("kind", "seasonal-compact");

        Set<Long> excluded = new LinkedHashSet<>();
        payload.path("seasons").properties().forEach(entry -> {
            JsonNode season = entry.getValue();
            if (season.path("excludedFromAutomation").booleanValue(false)) {
                excluded.addAll(serverIds(season.path("servers"), entry.getKey() + ".servers"));
            }
            excluded.addAll(serverIds(season.path("groups").path("aurora"),
                    entry.getKey() + ".groups.aurora"));
            excluded.addAll(serverIds(season.path("groups").path("eternalLand"),
                    entry.getKey() + ".groups.eternalLand"));
        });

        Set<Long> compactIds = new LinkedHashSet<>();
        ObjectNode seasons = (ObjectNode) result.path("seasons");
        seasons.properties().forEach(entry -> {
            ObjectNode season = (ObjectNode) entry.getValue();
            Set<Long> normal = serverIds(season.path("groups").path("normal"),
                    entry.getKey() + ".groups.normal");
            normal.removeAll(excluded);
            compactIds.addAll(normal);

            ObjectNode groups = (ObjectNode) season.path("groups");
            groups.set("normal", array(normal));
            groups.set("aurora", objectMapper.createArrayNode());
            groups.set("eternalLand", objectMapper.createArrayNode());

            ObjectNode subgroups = objectMapper.createObjectNode();
            subgroups.set("aurora", objectMapper.createObjectNode());
            subgroups.set("eternalLand", objectMapper.createObjectNode());
            season.set("subgroups", subgroups);
            season.set("servers", array(normal));
            season.put("count", normal.size());
        });

        ArrayNode ids = array(compactIds);
        result.set("allServers", ids.deepCopy());
        result.set("automationServerIds", ids.deepCopy());
        result.set("mapServerIds", ids.deepCopy());
        result.set("serverIds", ids.deepCopy());
        result.set("mapExcludedServerIds", objectMapper.createArrayNode());
        result.put("totalServers", compactIds.size());
        result.put("count", compactIds.size());
        result.put("automationServerCount", compactIds.size());
        result.put("mapServerCount", compactIds.size());
        Set<Long> quickIds = quickRewardIds(result);
        result.set("quickRewardServerIds", array(quickIds));
        result.put("quickRewardServerCount", quickIds.size());
        return result;
    }

    private ArrayNode array(Set<Long> values) {
        ArrayNode result = objectMapper.createArrayNode();
        values.forEach(result::add);
        return result;
    }

    private ValidationResult validate(JsonNode payload) {
        if (payload == null || !payload.isObject()) {
            throw invalid("payload must be a JSON object");
        }

        String kind = payload.path("kind").stringValue("");
        boolean popular;
        if ("seasonal-current".equals(kind)) popular = false;
        else if ("seasonal-popular".equals(kind)) popular = true;
        else throw invalid("unsupported kind: " + kind);

        int schemaVersion = payload.path("schemaVersion").intValue(0);
        if (schemaVersion < 4) {
            throw invalid("schemaVersion must be at least 4");
        }

        JsonNode seasons = payload.path("seasons");
        if (!seasons.isObject() || seasons.isEmpty()) {
            throw invalid("seasons must be a non-empty object");
        }

        Set<Long> expectedAll = new LinkedHashSet<>();
        Set<Long> expectedAutomation = new LinkedHashSet<>();
        Set<Long> expectedMap = new LinkedHashSet<>();
        Set<Long> entryServers = new LinkedHashSet<>();
        Set<Long> specialServers = new LinkedHashSet<>();

        seasons.properties().forEach(entry -> {
            String seasonName = entry.getKey();
            JsonNode season = entry.getValue();
            if (!season.isObject()) throw invalid(seasonName + " must be an object");

            Set<Long> seasonServers = serverIds(season.path("servers"), seasonName + ".servers");
            JsonNode groups = season.path("groups");
            if (!groups.isObject()) throw invalid(seasonName + ".groups must be an object");

            Set<Long> normal = serverIds(groups.path("normal"), seasonName + ".groups.normal");
            Set<Long> aurora = serverIds(groups.path("aurora"), seasonName + ".groups.aurora");
            Set<Long> eternalLand = serverIds(groups.path("eternalLand"), seasonName + ".groups.eternalLand");
            // 게임 화면에서는 전투 준비 서버가 오로라/영원의 땅에도 동시에 표시될 수 있다.
            // 따라서 그룹은 상호 배타적인 분류가 아니라 중첩 가능한 뷰로 취급한다.
            Set<Long> grouped = new LinkedHashSet<>(normal);
            grouped.addAll(aurora);
            grouped.addAll(eternalLand);
            requireSame(seasonName + ".servers", grouped, seasonServers);

            if (season.path("count").intValue(-1) != seasonServers.size()) {
                throw invalid(seasonName + ".count does not match servers");
            }

            validateSubgroups(seasonName, "aurora", season.path("subgroups").path("aurora"), aurora);
            validateSubgroups(seasonName, "eternalLand", season.path("subgroups").path("eternalLand"), eternalLand);

            expectedAll.addAll(seasonServers);
            specialServers.addAll(aurora);
            specialServers.addAll(eternalLand);
            if (season.path("excludedFromAutomation").booleanValue(false)) {
                entryServers.addAll(seasonServers);
            } else {
                expectedMap.addAll(normal);
            }
        });

        // 한 서버가 다른 시즌 탭에도 중복 노출되더라도 엔트리/특수 그룹 소속 이력이
        // 있으면 실제 지도 조사 대상에서는 제외한다. Top100은 allServers를 사용한다.
        expectedAutomation.addAll(expectedAll);
        expectedAutomation.removeAll(entryServers);
        expectedMap.removeAll(entryServers);
        expectedMap.removeAll(specialServers);

        Set<Long> allServers = serverIds(payload.path("allServers"), "allServers");
        Set<Long> automationServers = serverIds(payload.path("automationServerIds"), "automationServerIds");
        Set<Long> compatibleServers = serverIds(payload.path("serverIds"), "serverIds");
        Set<Long> mapServers = serverIds(payload.path("mapServerIds"), "mapServerIds");
        Set<Long> mapExcluded = serverIds(payload.path("mapExcludedServerIds"), "mapExcludedServerIds");

        requireSame("allServers", expectedAll, allServers);
        requireSame("automationServerIds", expectedAutomation, automationServers);
        requireSame("serverIds", expectedAutomation, compatibleServers);
        requireSame("mapServerIds", expectedMap, mapServers);

        Set<Long> expectedMapExcluded = new LinkedHashSet<>(expectedAll);
        expectedMapExcluded.removeAll(expectedMap);
        requireSame("mapExcludedServerIds", expectedMapExcluded, mapExcluded);

        requireCount(payload, "totalServers", expectedAll.size());
        requireCount(payload, "count", expectedAll.size());
        requireCount(payload, "automationServerCount", expectedAutomation.size());
        requireCount(payload, "mapServerCount", expectedMap.size());

        return new ValidationResult(popular, allServers);
    }

    private void validateSubgroups(String seasonName,
                                   String groupName,
                                   JsonNode subgroups,
                                   Set<Long> parentServers) {
        if (subgroups.isMissingNode() || subgroups.isNull()) return;
        if (!subgroups.isObject()) {
            throw invalid(seasonName + ".subgroups." + groupName + " must be an object");
        }

        Set<Long> assigned = new LinkedHashSet<>();
        subgroups.properties().forEach(entry -> {
            String subgroupId = entry.getKey();
            if (!subgroupId.matches("^S\\d{5,}$")) {
                throw invalid("invalid battlefield group id: " + subgroupId);
            }
            Set<Long> ids = serverIds(entry.getValue(),
                    seasonName + ".subgroups." + groupName + "." + subgroupId);
            if (!parentServers.containsAll(ids)) {
                throw invalid(subgroupId + " contains a server outside " + groupName);
            }
            for (long id : ids) {
                if (!assigned.add(id)) {
                    throw invalid("server " + id + " belongs to multiple " + groupName + " subgroups");
                }
            }
        });
    }

    private Set<Long> serverIds(JsonNode value, String field) {
        if (!value.isArray()) throw invalid(field + " must be an array");
        Set<Long> result = new LinkedHashSet<>();
        for (JsonNode node : value) {
            if (!node.isIntegralNumber()) throw invalid(field + " contains a non-integer server id");
            long id = node.longValue();
            if (id < 1 || id >= 10_000) throw invalid(field + " contains an invalid server id: " + id);
            if (!result.add(id)) throw invalid(field + " contains a duplicate server id: " + id);
        }
        return result;
    }

    private void requireSame(String field, Set<Long> expected, Set<Long> actual) {
        if (expected.equals(actual)) return;
        Set<Long> missing = new LinkedHashSet<>(expected);
        missing.removeAll(actual);
        Set<Long> unexpected = new LinkedHashSet<>(actual);
        unexpected.removeAll(expected);
        throw invalid(field + " mismatch; missing=" + missing + ", unexpected=" + unexpected);
    }

    private void requireCount(JsonNode payload, String field, int expected) {
        if (payload.path(field).intValue(-1) != expected) {
            throw invalid(field + " does not match actual server count " + expected);
        }
    }

    private InvalidServerListException invalid(String message) {
        return new InvalidServerListException("Invalid seasonal server list: " + message);
    }

    private record ValidationResult(boolean popular, Set<Long> allServers) {}
}
