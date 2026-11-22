package com.hacademy.datahub.web;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;

import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.hacademy.datahub.service.CrossPvpTop100Service;
import com.hacademy.datahub.service.FortCacheService;
import com.hacademy.datahub.storage.StorageLayout;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.ObjectNode;

@RestController
@RequestMapping("/api/v1/data")
public class DatasetReadController {

	private static final String CITY_REWARD_PATH = "rewards/city-rewards.json";

	private static final String CITY_REWARD_SERVER_PATH = "rewards/servers/";

	private static final String THIEF_PATH = "thieves/thieves.json";

	private static final String CROSS_PVP_TOP100_PATH = "cross-pvp/top100.json";

	private final StorageLayout storageLayout;
	private final ObjectMapper objectMapper;
	private final FortCacheService fortCaches;

	public DatasetReadController(StorageLayout storageLayout, ObjectMapper objectMapper, FortCacheService fortCaches) {
		this.storageLayout = storageLayout;
		this.objectMapper = objectMapper;
		this.fortCaches = fortCaches;
	}

	/**
	 * 도시보상 조회.
	 *
	 * 전체: GET /api/v1/data/city-rewards
	 *
	 * 특정 서버: GET /api/v1/data/city-rewards?serverId=3223
	 *
	 * 도시보상은 빠르게 변하는 데이터이므로 HTTP 캐시를 사용하지 않는다.
	 */
	@GetMapping("/city-rewards")
	public ResponseEntity<JsonNode> cityRewards(@RequestParam(required = false) String serverId) throws IOException {

		JsonNode response;

		if (serverId == null || serverId.isBlank()) {

			response = readWholeDataset("city-rewards", CITY_REWARD_PATH);

		} else {

			long parsedServerId = parseServerId(serverId);

			response = readCityRewardServer(parsedServerId);
		}

		return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(response);
	}

	/**
	 * 도둑 데이터 조회.
	 *
	 * 전체: GET /api/v1/data/thieves
	 *
	 * 특정 서버: GET /api/v1/data/thieves?serverId=3223
	 *
	 * 도둑 데이터는 기존처럼 짧은 public cache를 허용한다.
	 */
	@GetMapping("/thieves")
	public ResponseEntity<JsonNode> thieves(@RequestParam(required = false) String serverId) throws IOException {

		JsonNode source = readSource(THIEF_PATH, "thieves");

		JsonNode response;

		if (serverId == null || serverId.isBlank()) {

			response = normalizeWholeDataset("thieves", source);

		} else {

			long parsedServerId = parseServerId(serverId);

			response = filterByServer("thieves", source, String.valueOf(parsedServerId));
		}

		return ResponseEntity.ok().cacheControl(CacheControl.maxAge(Duration.ofSeconds(5)).cachePublic())
				.body(response);
	}

	/**
	 * 빠른보상용 활성 길드 앵커 캐시 조회.
	 *
	 * 전체: GET /api/v1/data/fort-cache
	 *
	 * 특정 서버: GET /api/v1/data/fort-cache?serverId=3223
	 *
	 * 실제 클라이언트에서는 전체 조회를 기본으로 사용한다.
	 *
	 * 한 번 전체 데이터를 받은 뒤:
	 *
	 * servers["3223"] servers["3224"]
	 *
	 * 형태로 메모리에서 조회하면 된다.
	 */
	@GetMapping("/fort-cache")
	public ResponseEntity<JsonNode> fortCache(@RequestParam(required = false) String serverId) throws IOException {

		JsonNode response;

		if (serverId == null || serverId.isBlank()) {

			response = normalizeWholeFortCache(fortCaches.readAll());

		} else {

			long parsedServerId = parseServerId(serverId);

			response = normalizeFortCacheServer(parsedServerId, fortCaches.readServer(parsedServerId));
		}

		/*
		 * 이 캐시는 풀스캔 직후 다른 조사기가 즉시 사용할 수 있어야 한다.
		 *
		 * 브라우저/CDN의 오래된 캐시를 사용하지 않는다.
		 */
		return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(response);
	}

	/**
	 * 전체 dataset 조회.
	 *
	 * 전체 조회에서는 locations의 각 항목을 deepCopy하지 않는다.
	 *
	 * 해당 요청에서 파일을 새로 읽어 만든 JsonNode이므로 그대로 응답에 연결해 불필요한 메모리 복사를 막는다.
	 */
	private JsonNode readWholeDataset(String dataset, String relativePath) throws IOException {

		JsonNode source = readSource(relativePath, dataset);

		return normalizeWholeDataset(dataset, source);
	}

	/**
	 * 특정 서버 도시보상 조회.
	 *
	 * aggregate: rewards/city-rewards.json
	 *
	 * 를 읽지 않고:
	 *
	 * rewards/servers/{serverId}.json
	 *
	 * 을 바로 읽는다.
	 */
	private JsonNode readCityRewardServer(long serverId) throws IOException {

		String relativePath = CITY_REWARD_SERVER_PATH + serverId + ".json";

		Path file = resolveDataFile(relativePath);

		if (!Files.isRegularFile(file)) {

			return emptyServerDataset("city-rewards", String.valueOf(serverId));
		}

		JsonNode source = objectMapper.readTree(file.toFile());

		return normalizeWholeDataset("city-rewards", source, String.valueOf(serverId));
	}

	/**
	 * 데이터 파일 읽기.
	 */
	private JsonNode readSource(String relativePath, String dataset) throws IOException {

		Path file = resolveDataFile(relativePath);

		if (!Files.isRegularFile(file)) {

			return emptyDataset(dataset);
		}

		return objectMapper.readTree(file.toFile());
	}

	/**
	 * 전체 데이터 응답 생성.
	 */
	private JsonNode normalizeWholeDataset(String dataset, JsonNode source) {

		return normalizeWholeDataset(dataset, source, null);
	}

	/**
	 * 전체 또는 특정 서버 dataset 응답 생성.
	 */
	private JsonNode normalizeWholeDataset(String dataset, JsonNode source, String serverId) {

		ArrayNode locations = findLocationArray(dataset, source);

		ObjectNode result = objectMapper.createObjectNode();

		result.put("ok", true);

		result.put("dataset", dataset);

		copyVersion(source, result);

		copyUpdatedAt(source, result);

		if (serverId != null) {

			result.put("serverId", serverId);
		}

		result.put("count", locations.size());

		/*
		 * deepCopy하지 않는다.
		 */
		result.set("locations", locations);

		return result;
	}

	/**
	 * 특정 서버 필터링.
	 *
	 * thieves처럼 서버별 개별 파일이 없는 aggregate dataset에서 사용한다.
	 */
	private JsonNode filterByServer(String dataset, JsonNode source, String requestedServerId) {

		ArrayNode sourceLocations = findLocationArray(dataset, source);

		ArrayNode outputLocations = objectMapper.createArrayNode();

		for (JsonNode location : sourceLocations) {

			if (!requestedServerId.equals(readServerId(location))) {
				continue;
			}

			/*
			 * 원본 location 객체를 그대로 연결한다.
			 */
			outputLocations.add(location);
		}

		ObjectNode result = objectMapper.createObjectNode();

		result.put("ok", true);

		result.put("dataset", dataset);

		copyVersion(source, result);

		copyUpdatedAt(source, result);

		result.put("serverId", requestedServerId);

		result.put("count", outputLocations.size());

		result.set("locations", outputLocations);

		return result;
	}

	/**
	 * Fort Cache 전체 조회 응답.
	 *
	 * 기존 dataset처럼 locations[]로 변환하지 않는다.
	 *
	 * 서버번호를 key로 사용하는 servers 객체를 그대로 유지해야 클라이언트가 O(1)에 가까운 형태로 캐시를 찾을 수 있다.
	 */
	private JsonNode normalizeWholeFortCache(JsonNode source) {

		ObjectNode result = objectMapper.createObjectNode();

		result.put("ok", true);

		result.put("dataset", FortCacheService.DATASET);

		copyVersion(source, result);

		copyUpdatedAt(source, result);

		JsonNode servers = source.path("servers");

		int serverCount = source.path("serverCount").asInt(servers.isObject() ? servers.size() : 0);

		int anchorCount = source.path("anchorCount").asInt(0);

		result.put("serverCount", serverCount);

		result.put("anchorCount", anchorCount);

		if (servers.isObject()) {

			result.set("servers", servers);

		} else {

			result.set("servers", objectMapper.createObjectNode());
		}

		return result;
	}

	/**
	 * Fort Cache 특정 서버 조회.
	 */
	private JsonNode normalizeFortCacheServer(long serverId, JsonNode cache) {

		ObjectNode result = objectMapper.createObjectNode();

		result.put("ok", true);

		result.put("dataset", FortCacheService.DATASET);

		result.put("serverId", serverId);

		boolean found = cache != null && cache.isObject() && cache.path("serverId").asLong(0) > 0;

		result.put("found", found);

		if (found) {

			result.set("cache", cache);

		} else {

			result.set("cache", objectMapper.createObjectNode());
		}

		return result;
	}

	/**
	 * dataset별 locations 배열 탐색.
	 */
	private ArrayNode findLocationArray(String dataset, JsonNode source) {

		JsonNode locations = source.path("locations");

		if (locations.isArray()) {

			return (ArrayNode) locations;
		}

		/*
		 * 구버전 도둑 파일 호환.
		 */
		if ("thieves".equals(dataset)) {

			JsonNode thieves = source.path("thieves");

			if (thieves.isArray()) {

				return (ArrayNode) thieves;
			}
		}

		/*
		 * 구버전 도시보상 파일 호환.
		 */
		if ("city-rewards".equals(dataset)) {

			JsonNode rewards = source.path("rewards");

			if (rewards.isArray()) {

				return (ArrayNode) rewards;
			}
		}

		return objectMapper.createArrayNode();
	}

	/**
	 * 여러 구버전 필드명까지 대응해서 location의 serverId를 찾는다.
	 */
	private String readServerId(JsonNode location) {

		for (String field : new String[] { "serverId", "serverNumber", "server", "worldId" }) {

			JsonNode value = location.get(field);

			if (value == null || value.isNull()) {
				continue;
			}

			if (value.isIntegralNumber()) {

				return String.valueOf(value.longValue());
			}

			if (value.isTextual()) {

				String text = value.textValue();

				if (text != null && !text.isBlank()) {

					return text.trim();
				}
			}
		}

		return null;
	}

	/**
	 * serverId 공통 검증.
	 */
	private long parseServerId(String serverId) {

		String normalized = serverId == null ? "" : serverId.trim();

		long parsed;

		try {

			parsed = Long.parseLong(normalized);

		} catch (NumberFormatException e) {

			throw new IllegalArgumentException("Invalid serverId: " + serverId);
		}

		if (parsed <= 0) {

			throw new IllegalArgumentException("Invalid serverId: " + serverId);
		}

		return parsed;
	}

	/**
	 * data 디렉터리 밖으로 접근할 수 없도록 resolve 이후 경로를 다시 검증한다.
	 */
	private Path resolveDataFile(String relativePath) {

		Path dataRoot = storageLayout.data().toAbsolutePath().normalize();

		Path file = dataRoot.resolve(relativePath).toAbsolutePath().normalize();

		if (!file.startsWith(dataRoot)) {

			throw new IllegalArgumentException("Invalid dataset path");
		}

		return file;
	}

	/**
	 * source의 version 전달.
	 */
	private void copyVersion(JsonNode source, ObjectNode target) {

		JsonNode version = source.path("version");

		if (version.isIntegralNumber()) {

			target.put("version", version.intValue());
		}
	}

	/**
	 * source의 updatedAt 전달.
	 */
	private void copyUpdatedAt(JsonNode source, ObjectNode target) {

		String updatedAt = source.path("updatedAt").stringValue(null);

		if (updatedAt != null && !updatedAt.isBlank()) {

			target.put("updatedAt", updatedAt);

		} else {

			target.putNull("updatedAt");
		}
	}

	/**
	 * 전체 dataset이 아직 없는 경우.
	 */
	private JsonNode emptyDataset(String dataset) {

		ObjectNode result = objectMapper.createObjectNode();

		result.put("ok", true);

		result.put("dataset", dataset);

		result.putNull("updatedAt");

		result.put("count", 0);

		result.set("locations", objectMapper.createArrayNode());

		return result;
	}

	/**
	 * 특정 서버 dataset이 아직 없는 경우.
	 */
	private JsonNode emptyServerDataset(String dataset, String serverId) {

		ObjectNode result = objectMapper.createObjectNode();

		result.put("ok", true);

		result.put("dataset", dataset);

		result.put("serverId", serverId);

		result.putNull("updatedAt");

		result.put("count", 0);

		result.set("locations", objectMapper.createArrayNode());

		return result;
	}

	/**
	 * 크로스 PVP TOP100 최신 조사 결과 조회.
	 *
	 * GET /api/v1/data/cross-pvp/top100
	 */
	@GetMapping("/cross-pvp/top100")
	public ResponseEntity<JsonNode> crossPvpTop100() throws IOException {

		Path file = resolveDataFile(CROSS_PVP_TOP100_PATH);

		JsonNode response;

		if (Files.isRegularFile(file)) {

			response = objectMapper.readTree(file.toFile());

		} else {

			ObjectNode empty = objectMapper.createObjectNode();

			empty.put("ok", true);
			empty.put("dataset", "cross-pvp-top100");
			empty.putNull("collectedAt");
			empty.putNull("receivedAt");
			empty.put("attempted", 0);
			empty.put("completed", 0);
			empty.put("failed", 0);
			empty.put("stopped", false);

			empty.set("results", objectMapper.createArrayNode());

			empty.set("mappedResults", objectMapper.createArrayNode());

			empty.set("errors", objectMapper.createArrayNode());

			response = empty;
		}

		return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(response);
	}
}