package com.hacademy.datahub.publish;

import com.hacademy.datahub.config.DataHubProperties;
import com.hacademy.datahub.storage.StorageLayout;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ObjectNode;

import java.io.IOException;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.time.Instant;
import java.util.Arrays;
import java.util.Base64;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

@Component
public class GithubPublishScheduler {
	private static final Logger log = LoggerFactory.getLogger(GithubPublishScheduler.class);
	private static final Duration DEFAULT_RATE_LIMIT_BACKOFF = Duration.ofMinutes(5);
	private static final Duration SERVER_ERROR_BACKOFF = Duration.ofMinutes(1);
	private static final Duration CLIENT_ERROR_BACKOFF = Duration.ofMinutes(5);
	private static final Duration UNKNOWN_ERROR_BACKOFF = Duration.ofMinutes(1);

	private final DirtyRegistry dirtyRegistry;
	private final DataHubProperties properties;
	private final StorageLayout layout;
	private final ObjectMapper objectMapper;
	private final HttpClient httpClient = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(15)).build();
	private final Map<String, String> shaCache = new ConcurrentHashMap<>();

	private Instant lastWrite = Instant.EPOCH;
	private Instant blockedUntil = Instant.EPOCH;

	private String lastAttemptedDataset = "";

	public GithubPublishScheduler(DirtyRegistry dirtyRegistry, DataHubProperties properties, StorageLayout layout,
			ObjectMapper objectMapper) {
		this.dirtyRegistry = dirtyRegistry;
		this.properties = properties;
		this.layout = layout;
		this.objectMapper = objectMapper;
	}

	@Scheduled(cron = "0 * * * * *")
	public synchronized void publishNext() {

		Instant now = Instant.now();

		if (!properties.getGithub().isEnabled())
			return;
		if (now.isBefore(blockedUntil))
			return;

		Duration minimumInterval = properties.getGithub().getMinimumInterval();

		if (Duration.between(lastWrite, now).compareTo(minimumInterval) < 0) {
			return;
		}

		var datasets = dirtyRegistry.snapshot().stream().sorted().toList();

		if (datasets.isEmpty())
			return;

		// 지난번 시도한 데이터셋의 다음 항목부터 시작
		int startIndex = 0;

		while (startIndex < datasets.size() && datasets.get(startIndex).compareTo(lastAttemptedDataset) <= 0) {
			startIndex++;
		}

		if (startIndex >= datasets.size()) {
			startIndex = 0;
		}

		// 설정되지 않은 데이터셋은 건너뛴다
		for (int i = 0; i < datasets.size(); i++) {

			String dataset = datasets.get((startIndex + i) % datasets.size());

			DataHubProperties.Destination destination = properties.getGithub().getDestinations().get(dataset);

			if (destination == null) {
				log.debug("GitHub destination is not configured: {}", dataset);
				continue;
			}

			// 실패하더라도 다음번에는 다른 데이터셋에 기회 제공
			lastAttemptedDataset = dataset;

			try {
				long revision = dirtyRegistry.revision(dataset);
				publish(dataset, destination);

				// 업로드 중 새 보상이 들어왔다면 다음 주기에 다시 게시한다.
				dirtyRegistry.clearIfUnchanged(dataset, revision);

				lastWrite = Instant.now();
				blockedUntil = Instant.EPOCH;

				log.info("GitHub publish completed for dataset={} repository={}/{} path={}", dataset,
						destination.getOwner(), destination.getRepository(), destination.getPath());

			} catch (GithubException error) {

				Duration backoff = calculateBackoff(error);
				blockedUntil = Instant.now().plus(backoff);

				log.error("GitHub publish failed for dataset={} status={} requestId={} retryAt={} message={}", dataset,
						error.status, error.requestId, blockedUntil, error.getMessage(), error);

			} catch (Exception error) {

				blockedUntil = Instant.now().plus(UNKNOWN_ERROR_BACKOFF);

				log.error("GitHub publish failed for dataset={} retryAt={}", dataset, blockedUntil, error);
			}

			// 실행당 하나의 파일만 처리
			break;
		}
	}

	private Duration calculateBackoff(GithubException error) {
		if (error.retryAfter != null && !error.retryAfter.isNegative() && !error.retryAfter.isZero()) {
			return error.retryAfter;
		}
		if (error.status == 403 || error.status == 429) {
			return DEFAULT_RATE_LIMIT_BACKOFF;
		}
		if (error.status == 0 || error.status >= 500) {
			return SERVER_ERROR_BACKOFF;
		}
		return CLIENT_ERROR_BACKOFF;
	}

	private void publish(String dataset, DataHubProperties.Destination destination)
			throws IOException, InterruptedException {
		validate(destination);

		Path dataRoot = layout.data().toAbsolutePath().normalize();
		Path file = dataRoot.resolve(destination.getLocalPath()).normalize();

		if (!file.startsWith(dataRoot) || !Files.isRegularFile(file)) {
			throw new IOException("Publish source does not exist: " + file);
		}

		String apiUrl = "https://api.github.com/repos/" + encode(destination.getOwner()) + "/"
				+ encode(destination.getRepository()) + "/contents/" + encodePath(destination.getPath());

		String cacheKey = destination.getOwner() + "/" + destination.getRepository() + "/" + destination.getPath();

		String sha = shaCache.get(cacheKey);
		if (sha == null || sha.isBlank()) {
			sha = fetchSha(apiUrl, destination.getBranch());
			cacheSha(cacheKey, sha);
		}

		ObjectNode body = objectMapper.createObjectNode();
		body.put("message", "Publish " + dataset + " from topwar-datahub");
		body.put("content", Base64.getEncoder().encodeToString(Files.readAllBytes(file)));
		body.put("branch", destination.getBranch());
		if (sha != null && !sha.isBlank())
			body.put("sha", sha);

		try {
			JsonNode result = send("PUT", apiUrl, body);
			cacheSha(cacheKey, result.path("content").path("sha").asString(null));
		} catch (GithubException error) {
			if (error.status != 409 && error.status != 422)
				throw error;

			String refreshedSha = fetchSha(apiUrl, destination.getBranch());
			if (refreshedSha == null || refreshedSha.isBlank()) {
				body.remove("sha");
			} else {
				body.put("sha", refreshedSha);
			}

			JsonNode result = send("PUT", apiUrl, body);
			cacheSha(cacheKey, result.path("content").path("sha").asString(refreshedSha));
		}
	}

	private void cacheSha(String cacheKey, String sha) {
		if (sha != null && !sha.isBlank()) {
			shaCache.put(cacheKey, sha);
		} else {
			shaCache.remove(cacheKey);
		}
	}

	private String fetchSha(String apiUrl, String branch) {
		try {
			return send("GET", apiUrl + "?ref=" + encode(branch), null).path("sha").asString(null);
		} catch (GithubException error) {
			if (error.status == 404)
				return null;
			throw error;
		} catch (Exception error) {
			throw new GithubException(0, null, null, "GitHub SHA request failed", error);
		}
	}

	private JsonNode send(String method, String url, JsonNode body) throws IOException, InterruptedException {
		HttpRequest.Builder builder = HttpRequest.newBuilder(URI.create(url)).timeout(Duration.ofSeconds(30))
				.header("Accept", "application/vnd.github+json")
				.header("Authorization", "Bearer " + properties.getGithub().getToken())
				.header("X-GitHub-Api-Version", "2022-11-28");

		if (body == null) {
			builder.GET();
		} else {
			builder.header("Content-Type", "application/json").method(method,
					HttpRequest.BodyPublishers.ofString(objectMapper.writeValueAsString(body)));
		}

		HttpResponse<String> response = httpClient.send(builder.build(), HttpResponse.BodyHandlers.ofString());

		String responseBody = response.body() == null ? "" : response.body();
		JsonNode result = parseResponseBody(responseBody);

		if (response.statusCode() < 200 || response.statusCode() >= 300) {
			Duration retryAfter = parseRetryAfter(response);
			String requestId = response.headers().firstValue("X-GitHub-Request-Id").orElse(null);
			String message = result.path("message").asString("");

			if (message.isBlank()) {
				message = responseBody.isBlank() ? "GitHub request failed" : abbreviate(responseBody, 500);
			}

			throw new GithubException(response.statusCode(), retryAfter, requestId, message, null);
		}

		return result;
	}

	private JsonNode parseResponseBody(String responseBody) {
		if (responseBody == null || responseBody.isBlank()) {
			return objectMapper.createObjectNode();
		}

		try {
			return objectMapper.readTree(responseBody);
		} catch (Exception ignored) {
			ObjectNode fallback = objectMapper.createObjectNode();
			fallback.put("message", abbreviate(responseBody, 500));
			return fallback;
		}
	}

	private Duration parseRetryAfter(HttpResponse<?> response) {
		return response.headers().firstValue("Retry-After").map(value -> {
			try {
				return Duration.ofSeconds(Long.parseLong(value));
			} catch (Exception ignored) {
				return null;
			}
		}).orElse(null);
	}

	private String abbreviate(String value, int maximumLength) {
		if (value == null)
			return "";
		String normalized = value.replaceAll("\\s+", " ").trim();
		if (normalized.length() <= maximumLength)
			return normalized;
		return normalized.substring(0, maximumLength) + "...";
	}

	private void validate(DataHubProperties.Destination destination) {
		if (properties.getGithub().getToken() == null || properties.getGithub().getToken().isBlank()) {
			throw new IllegalStateException("GitHub token is empty");
		}

		if (destination.getOwner().isBlank() || destination.getRepository().isBlank() || destination.getPath().isBlank()
				|| destination.getLocalPath().isBlank()) {
			throw new IllegalStateException("Incomplete GitHub destination");
		}
	}

	private String encode(String value) {
		return URLEncoder.encode(value, StandardCharsets.UTF_8).replace("+", "%20");
	}

	private String encodePath(String value) {
		return String.join("/", Arrays.stream(value.split("/")).map(this::encode).toList());
	}

	private static final class GithubException extends RuntimeException {
		private final int status;
		private final Duration retryAfter;
		private final String requestId;

		private GithubException(int status, Duration retryAfter, String requestId, String message, Throwable cause) {
			super(message, cause);
			this.status = status;
			this.retryAfter = retryAfter;
			this.requestId = requestId;
		}
	}
}