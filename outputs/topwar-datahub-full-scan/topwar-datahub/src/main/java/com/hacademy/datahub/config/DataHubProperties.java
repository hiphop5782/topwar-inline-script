package com.hacademy.datahub.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

import java.nio.file.Path;
import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@ConfigurationProperties(prefix = "topwar")
public class DataHubProperties {
	private final Storage storage = new Storage();
	private final Security security = new Security();
	private final Github github = new Github();
	private final Retention retention = new Retention();
	private final QuickRewardDispatch quickRewardDispatch = new QuickRewardDispatch();
	private final QuickRewardDispatch fullScanDispatch = fullScanDefaults();

	private static QuickRewardDispatch fullScanDefaults() {
		QuickRewardDispatch settings = new QuickRewardDispatch();
		settings.setBatchSize(3);
		settings.setLeaseDuration(Duration.ofMinutes(10));
		return settings;
	}

	public QuickRewardDispatch getFullScanDispatch() { return fullScanDispatch; }

	public QuickRewardDispatch getQuickRewardDispatch() {
		return quickRewardDispatch;
	}

	public static class QuickRewardDispatch {
		private int batchSize = 10;
		private int maximumBatchSize = 50;
		private Duration leaseDuration = Duration.ofSeconds(180);
		private Duration heartbeatInterval = Duration.ofSeconds(30);
		private Duration retryDelay = Duration.ofSeconds(5);
		private boolean repeat = true;

		public int getBatchSize() { return batchSize; }
		public void setBatchSize(int value) { batchSize = value; }
		public int getMaximumBatchSize() { return maximumBatchSize; }
		public void setMaximumBatchSize(int value) { maximumBatchSize = value; }
		public Duration getLeaseDuration() { return leaseDuration; }
		public void setLeaseDuration(Duration value) { leaseDuration = value; }
		public Duration getHeartbeatInterval() { return heartbeatInterval; }
		public void setHeartbeatInterval(Duration value) { heartbeatInterval = value; }
		public Duration getRetryDelay() { return retryDelay; }
		public void setRetryDelay(Duration value) { retryDelay = value; }
		public boolean isRepeat() { return repeat; }
		public void setRepeat(boolean value) { repeat = value; }
	}

	public Storage getStorage() {
		return storage;
	}

	public Security getSecurity() {
		return security;
	}

	public Github getGithub() {
		return github;
	}

	public Retention getRetention() {
		return retention;
	}

	public static class Storage {
		private Path root = Path.of(System.getProperty("user.home"), "AppData", "Local", "TopWarDataHub");
		private Path backupRoot = Path.of("D:/topwar-datahub-backup");

		public Path getRoot() {
			return root;
		}

		public void setRoot(Path root) {
			this.root = root;
		}

		public Path getBackupRoot() {
			return backupRoot;
		}

		public void setBackupRoot(Path backupRoot) {
			this.backupRoot = backupRoot;
		}
	}

	public static class Security {
		private Map<String, String> scannerKeys = new LinkedHashMap<>();
		private List<String> allowedOrigins = List.of("http://localhost:5173");

		public Map<String, String> getScannerKeys() {
			return scannerKeys;
		}

		public void setScannerKeys(Map<String, String> scannerKeys) {
			this.scannerKeys = scannerKeys;
		}

		public List<String> getAllowedOrigins() {
			return allowedOrigins;
		}

		public void setAllowedOrigins(List<String> allowedOrigins) {
			this.allowedOrigins = allowedOrigins;
		}
	}

	public static class Github {
		private boolean enabled;
		private String token = "";
		private Duration minimumInterval = Duration.ofMinutes(1);
		private Map<String, Destination> destinations = new LinkedHashMap<>();
		private final Database database = new Database();

		public boolean isEnabled() {
			return enabled;
		}

		public void setEnabled(boolean enabled) {
			this.enabled = enabled;
		}

		public String getToken() {
			return token;
		}

		public void setToken(String token) {
			this.token = token;
		}

		public Duration getMinimumInterval() {
			return minimumInterval;
		}

		public void setMinimumInterval(Duration minimumInterval) {
			this.minimumInterval = minimumInterval;
		}

		public Map<String, Destination> getDestinations() {
			return destinations;
		}

		public void setDestinations(Map<String, Destination> destinations) {
			this.destinations = destinations;
		}

		public Database getDatabase() {
			return database;
		}
	}

	public static class Destination {
		private String owner = "";
		private String repository = "";
		private String branch = "main";
		private String path = "";
		private String localPath = "";

		public String getOwner() {
			return owner;
		}

		public void setOwner(String owner) {
			this.owner = owner;
		}

		public String getRepository() {
			return repository;
		}

		public void setRepository(String repository) {
			this.repository = repository;
		}

		public String getBranch() {
			return branch;
		}

		public void setBranch(String branch) {
			this.branch = branch;
		}

		public String getPath() {
			return path;
		}

		public void setPath(String path) {
			this.path = path;
		}

		public String getLocalPath() {
			return localPath;
		}

		public void setLocalPath(String localPath) {
			this.localPath = localPath;
		}
	}

	public static class Database {
		private boolean enabled;
		private String owner = "";
		private String repository = "";
		private String branch = "main";
		private final MapPublish map = new MapPublish();
		private final Top100Publish top100 = new Top100Publish();

		public boolean isEnabled() {
			return enabled;
		}

		public void setEnabled(boolean enabled) {
			this.enabled = enabled;
		}

		public String getOwner() {
			return owner;
		}

		public void setOwner(String owner) {
			this.owner = owner;
		}

		public String getRepository() {
			return repository;
		}

		public void setRepository(String repository) {
			this.repository = repository;
		}

		public String getBranch() {
			return branch;
		}

		public void setBranch(String branch) {
			this.branch = branch;
		}

		public MapPublish getMap() {
			return map;
		}

		public Top100Publish getTop100() {
			return top100;
		}
	}

	public static class MapPublish {

		private boolean enabled = true;
		private String localPath = "map/servers";
		private String remotePath = "realpower";
		private Duration publishInterval = Duration.ofMinutes(10);
		private Duration idleFlushDelay = Duration.ofMinutes(10);
		private int maximumFilesPerCommit = 100;

		public boolean isEnabled() {
			return enabled;
		}

		public void setEnabled(boolean enabled) {
			this.enabled = enabled;
		}

		public String getLocalPath() {
			return localPath;
		}

		public void setLocalPath(String localPath) {
			this.localPath = localPath;
		}

		public String getRemotePath() {
			return remotePath;
		}

		public void setRemotePath(String remotePath) {
			this.remotePath = remotePath;
		}

		public Duration getPublishInterval() {
			return publishInterval;
		}

		public void setPublishInterval(Duration publishInterval) {
			this.publishInterval = publishInterval;
		}

		public Duration getIdleFlushDelay() {
			return idleFlushDelay;
		}

		public void setIdleFlushDelay(Duration idleFlushDelay) {
			this.idleFlushDelay = idleFlushDelay;
		}

		public int getMaximumFilesPerCommit() {
			return maximumFilesPerCommit;
		}

		public void setMaximumFilesPerCommit(int maximumFilesPerCommit) {
			this.maximumFilesPerCommit = maximumFilesPerCommit;
		}
	}

	public static class Top100Publish {

		private String localPath = "top100/batches";

		private String outputPath = "database-output";

		private Duration completionDelay = Duration.ofMinutes(2);

		private Duration incompleteBatchTtl = Duration.ofHours(24);

		private String powerPath = "power";

		private String serverListPath = "servers";

		public String getLocalPath() {
			return localPath;
		}

		public void setLocalPath(String localPath) {
			this.localPath = localPath;
		}

		public String getOutputPath() {
			return outputPath;
		}

		public void setOutputPath(String outputPath) {
			this.outputPath = outputPath;
		}

		public Duration getCompletionDelay() {
			return completionDelay;
		}

		public void setCompletionDelay(Duration completionDelay) {
			this.completionDelay = completionDelay;
		}

		public Duration getIncompleteBatchTtl() {
			return incompleteBatchTtl;
		}

		public void setIncompleteBatchTtl(Duration incompleteBatchTtl) {
			this.incompleteBatchTtl = incompleteBatchTtl;
		}

		public String getPowerPath() {
			return powerPath;
		}

		public void setPowerPath(String powerPath) {
			this.powerPath = powerPath;
		}

		public String getServerListPath() {
			return serverListPath;
		}

		public void setServerListPath(String serverListPath) {
			this.serverListPath = serverListPath;
		}
	}

	public static class Retention {
		private Duration cityRewardTtl = Duration.ofMinutes(35);
		private Duration thiefTtl = Duration.ofMinutes(20);
		private Duration cleanupInterval = Duration.ofMinutes(1);
		private int dailyBackups = 14;

		public Duration getCityRewardTtl() {
			return cityRewardTtl;
		}

		public void setCityRewardTtl(Duration cityRewardTtl) {
			this.cityRewardTtl = cityRewardTtl;
		}

		public Duration getThiefTtl() {
			return thiefTtl;
		}

		public void setThiefTtl(Duration thiefTtl) {
			this.thiefTtl = thiefTtl;
		}

		public Duration getCleanupInterval() {
			return cleanupInterval;
		}

		public void setCleanupInterval(Duration cleanupInterval) {
			this.cleanupInterval = cleanupInterval;
		}

		public int getDailyBackups() {
			return dailyBackups;
		}

		public void setDailyBackups(int dailyBackups) {
			this.dailyBackups = dailyBackups;
		}
	}
}
