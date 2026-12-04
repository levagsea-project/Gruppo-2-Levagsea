package quorma.backend.admin;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.time.LocalDate;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/admin/stats")
@Tag(name = "Admin stats", description = "The platform, its growth and the credit economy, for the backoffice dashboard. Admins only (covered by `/admin/**`). Card balance figures are `GET /admin/telemetry/cards`.")
public class AdminStatsController {

    private final AdminStatsService stats;

    public AdminStatsController(AdminStatsService stats) {
        this.stats = stats;
    }

    @GetMapping("/platform")
    @Operation(operationId = "getPlatformStats", summary = "The platform in numbers",
            description = "Players (admins are not counted), how many are disabled, new and active in the last 7 and 30 days (active = logged in), finished series, games, trades, packs opened and cards owned.")
    @ApiResponse(responseCode = "200", description = "The figures, as of now")
    public PlatformStatsResponse platform() {
        return stats.platform();
    }

    @GetMapping("/growth")
    @Operation(operationId = "getGrowthStats", summary = "Registrations and series per day",
            description = "Per day (UTC) over an inclusive range: new players, the number of players at the end of the day and finished series. Every day of the range is present, with zeros. Default range: the last 30 days; at most 366 days.")
    @ApiResponse(responseCode = "200", description = "One entry per day")
    @ApiResponse(responseCode = "400", description = "`from` after `to`, or more than 366 days. Body `code`: admin.range_invalid", content = @Content)
    public GrowthResponse growth(
            @Parameter(description = "First day, `YYYY-MM-DD` (UTC). Default: 29 days before `to`") @RequestParam(name = "from", required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @Parameter(description = "Last day, `YYYY-MM-DD` (UTC). Default: today") @RequestParam(name = "to", required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to) {
        return stats.growth(from, to);
    }

    @GetMapping("/economy")
    @Operation(operationId = "getEconomyStats", summary = "The credit economy",
            description = "Over an inclusive range of days (UTC): credits in circulation now, credits issued and spent in total, per movement type (registration bonus, pack purchase, trade, match reward, adjustment), packs sold per pack type and the same per day, every day present. Default range: the last 30 days; at most 366 days.")
    @ApiResponse(responseCode = "200", description = "Totals, flows, pack sales and days")
    @ApiResponse(responseCode = "400", description = "`from` after `to`, or more than 366 days. Body `code`: admin.range_invalid", content = @Content)
    public EconomyResponse economy(
            @Parameter(description = "First day, `YYYY-MM-DD` (UTC). Default: 29 days before `to`") @RequestParam(name = "from", required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @Parameter(description = "Last day, `YYYY-MM-DD` (UTC). Default: today") @RequestParam(name = "to", required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to) {
        return stats.economy(from, to);
    }
}
