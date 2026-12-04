package quorma.backend.admin;

import java.time.LocalDate;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import quorma.backend.common.ErrorCodes;

/** Numbers for the backoffice: the platform, its growth and the credit economy. Read only, over the tables the game writes. */
@Service
@Transactional(readOnly = true)
public class AdminStatsService {

    /** The longest range a client may ask for, in days. */
    static final int MAX_DAYS = 366;

    /** First instant of {@code :from} and first instant after {@code :to}, in UTC. */
    private static final String START = "(cast(cast(:from as date) as timestamp) at time zone 'UTC')";
    private static final String END = "((cast(cast(:to as date) as timestamp) + interval '1 day') at time zone 'UTC')";

    private final JdbcClient jdbc;

    public AdminStatsService(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    public PlatformStatsResponse platform() {
        return jdbc.sql("select"
                        + " (select count(*) from users where role = 'PLAYER') as players,"
                        + " (select count(*) from users where role = 'PLAYER' and disabled_at is not null) as disabled,"
                        + " (select count(*) from users where role = 'PLAYER' and created_at >= now() - interval '7 days') as new7,"
                        + " (select count(*) from users where role = 'PLAYER' and created_at >= now() - interval '30 days') as new30,"
                        + " (select count(*) from users where role = 'PLAYER' and last_login_at >= now() - interval '7 days') as active7,"
                        + " (select count(*) from users where role = 'PLAYER' and last_login_at >= now() - interval '30 days') as active30,"
                        + " (select count(*) from match_series where status = 'FINISHED') as series,"
                        + " (select count(*) from match_series where status = 'FINISHED' and finished_at >= now() - interval '7 days') as series7,"
                        + " (select count(*) from matches) as games,"
                        + " (select count(*) from trades where status = 'ACCEPTED') as trades_accepted,"
                        + " (select count(*) from trades where status = 'PENDING') as trades_pending,"
                        + " (select count(*) from pack_openings) as packs,"
                        + " (select count(*) from card_instances) as cards")
                .query((rs, n) -> new PlatformStatsResponse(rs.getLong("players"), rs.getLong("disabled"),
                        rs.getLong("new7"), rs.getLong("new30"), rs.getLong("active7"), rs.getLong("active30"),
                        rs.getLong("series"), rs.getLong("series7"), rs.getLong("games"),
                        rs.getLong("trades_accepted"), rs.getLong("trades_pending"), rs.getLong("packs"),
                        rs.getLong("cards")))
                .single();
    }

    public GrowthResponse growth(LocalDate from, LocalDate to) {
        LocalDate end = to == null ? today() : to;
        LocalDate start = from == null ? end.minusDays(29) : from;
        requireRange(start, end);
        long before = jdbc.sql("select count(*) from users where role = 'PLAYER' and created_at < " + START)
                .param("from", start).query(Long.class).single();
        Map<LocalDate, Long> registrations = perDay("select cast(created_at at time zone 'UTC' as date) as day,"
                + " count(*) as n from users where role = 'PLAYER' and created_at >= " + START
                + " and created_at < " + END + " group by 1", start, end);
        Map<LocalDate, Long> series = perDay("select cast(finished_at at time zone 'UTC' as date) as day,"
                + " count(*) as n from match_series where status = 'FINISHED' and finished_at >= " + START
                + " and finished_at < " + END + " group by 1", start, end);
        List<GrowthResponse.Day> days = new ArrayList<>();
        long total = before;
        for (LocalDate d = start; !d.isAfter(end); d = d.plusDays(1)) {
            long registered = registrations.getOrDefault(d, 0L);
            total += registered;
            days.add(new GrowthResponse.Day(d, registered, total, series.getOrDefault(d, 0L)));
        }
        return new GrowthResponse(start, end, days);
    }

    public EconomyResponse economy(LocalDate from, LocalDate to) {
        LocalDate end = to == null ? today() : to;
        LocalDate start = from == null ? end.minusDays(29) : from;
        requireRange(start, end);
        long circulation = jdbc.sql("select coalesce(sum(credits), 0) from users where role = 'PLAYER'")
                .query(Long.class).single();
        String range = " created_at >= " + START + " and created_at < " + END;
        List<EconomyResponse.Flow> flows = jdbc.sql("select type,"
                        + " coalesce(sum(case when amount > 0 then amount else 0 end), 0) as issued,"
                        + " coalesce(sum(case when amount < 0 then -amount else 0 end), 0) as spent,"
                        + " count(*) as movements from credit_transactions where" + range + " group by type order by type")
                .param("from", start).param("to", end)
                .query((rs, n) -> new EconomyResponse.Flow(rs.getString("type"), rs.getLong("issued"),
                        rs.getLong("spent"), rs.getLong("movements")))
                .list();
        List<EconomyResponse.PackSales> packs = jdbc.sql("select pack_type, count(*) as packs,"
                        + " coalesce(sum(price), 0) as spent from pack_openings where" + range
                        + " group by pack_type order by packs desc, pack_type")
                .param("from", start).param("to", end)
                .query((rs, n) -> new EconomyResponse.PackSales(rs.getString("pack_type"), rs.getLong("packs"),
                        rs.getLong("spent")))
                .list();
        Map<LocalDate, long[]> ledgerDays = new TreeMap<>();
        jdbc.sql("select cast(created_at at time zone 'UTC' as date) as day,"
                        + " coalesce(sum(case when amount > 0 then amount else 0 end), 0) as issued,"
                        + " coalesce(sum(case when amount < 0 then -amount else 0 end), 0) as spent"
                        + " from credit_transactions where" + range + " group by 1")
                .param("from", start).param("to", end)
                .query((rs, n) -> {
                    ledgerDays.put(rs.getObject("day", LocalDate.class),
                            new long[]{rs.getLong("issued"), rs.getLong("spent")});
                    return n;
                }).list();
        Map<LocalDate, Long> packDays = perDay("select cast(created_at at time zone 'UTC' as date) as day,"
                + " count(*) as n from pack_openings where" + range + " group by 1", start, end);
        List<EconomyResponse.Day> days = new ArrayList<>();
        for (LocalDate d = start; !d.isAfter(end); d = d.plusDays(1)) {
            long[] money = ledgerDays.getOrDefault(d, new long[]{0, 0});
            days.add(new EconomyResponse.Day(d, packDays.getOrDefault(d, 0L), money[0], money[1]));
        }
        long issued = flows.stream().mapToLong(EconomyResponse.Flow::issued).sum();
        long spent = flows.stream().mapToLong(EconomyResponse.Flow::spent).sum();
        return new EconomyResponse(start, end, circulation, issued, spent, flows, packs, days);
    }

    private Map<LocalDate, Long> perDay(String sql, LocalDate from, LocalDate to) {
        Map<LocalDate, Long> out = new TreeMap<>();
        jdbc.sql(sql).param("from", from).param("to", to)
                .query((rs, n) -> {
                    out.put(rs.getObject("day", LocalDate.class), rs.getLong("n"));
                    return n;
                }).list();
        return out;
    }

    private static LocalDate today() {
        return LocalDate.now(ZoneOffset.UTC);
    }

    private static void requireRange(LocalDate from, LocalDate to) {
        if (from.isAfter(to) || ChronoUnit.DAYS.between(from, to) + 1 > MAX_DAYS) {
            throw new AdminException(HttpStatus.BAD_REQUEST, ErrorCodes.ADMIN_RANGE_INVALID);
        }
    }
}
