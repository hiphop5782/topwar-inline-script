import com.hacademy.datahub.service.CrossPvpTop100Service;
import com.hacademy.datahub.storage.AtomicJsonStorage;
import com.hacademy.datahub.publish.DirtyRegistry;
import tools.jackson.databind.*;
import tools.jackson.databind.node.*;

public class PowerRepro {
    static final ObjectMapper mapper = new ObjectMapper();
    static ObjectNode payload(boolean modern, String branch, long ranking, long internal, String time) {
        ObjectNode payload = mapper.createObjectNode();
        payload.put("completed", 100).put("collectedAt", time);
        ArrayNode results = payload.putArray("results");
        for (int i = 1; i <= 100; i++) {
            ObjectNode p = results.addObject();
            p.put("uid", String.valueOf(i)).put("rank", i).put("rankingPower", ranking).put("collectedAt", time);
            ArrayNode formations = p.putArray("formations");
            ObjectNode f = formations.addObject();
            f.put("power", internal).put("totalArmy", 4200);
            f.putArray("heroes").addObject().put("id", branch.equals("air") ? 338 : 240);
            if (modern) {
                ObjectNode b = p.putObject("branches").putObject(branch);
                b.put("power", ranking).put("collectedAt", time).put("totalArmy", 4200);
                b.set("formations", formations.deepCopy());
            }
        }
        return payload;
    }
    static void verify(String label, long actual, long expected) {
        if (actual != expected) throw new AssertionError(label + ": " + actual);
        System.out.println(label + " = " + actual);
    }
    public static void main(String[] args) throws Exception {
        AtomicJsonStorage storage = new AtomicJsonStorage();
        CrossPvpTop100Service service = new CrossPvpTop100Service(storage, new DirtyRegistry(), mapper);
        service.replace(payload(false, "air", 380000000, 100000000, "2026-11-10T00:00:00Z"));
        verify("Legacy air: sent rankingPower 380M, stored branch power", storage.data.path("results").get(0).path("branches").path("air").path("power").asLong(), 100000000);
        service.replace(payload(true, "navy", 390000000, 110000000, "2026-11-19T00:00:00Z"));
        JsonNode p = storage.data.path("results").get(0);
        verify("Modern navy stored power", p.path("branches").path("navy").path("power").asLong(), 390000000);
        verify("Old air survives navy update", p.path("branches").path("air").path("power").asLong(), 100000000);
        verify("Mapped air also uses internal power", storage.data.path("mappedResults").get(0).path("branches").path("air").path("power").asLong(), 100000000);
        service.replace(payload(true, "air", 380000000, 100000000, "2026-11-19T01:00:00Z"));
        verify("Modern air upload preserves explicit 380M", storage.data.path("results").get(0).path("branches").path("air").path("power").asLong(), 380000000);
    }
}
