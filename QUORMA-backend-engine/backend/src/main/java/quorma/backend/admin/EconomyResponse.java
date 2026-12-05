package quorma.backend.admin;

import java.time.LocalDate;
import java.util.List;

/**
 * The credit economy over an inclusive range of days (UTC). {@code creditsInCirculation} is today's total of every
 * player's balance, whatever the range. Per type: {@code issued} is what the ledger gave, {@code spent} what it took.
 */
public record EconomyResponse(LocalDate from, LocalDate to, long creditsInCirculation, long creditsIssued,
                              long creditsSpent, List<Flow> flows, List<PackSales> packs, List<Day> days) {

    /** The ledger of one movement type in the range. */
    public record Flow(String type, long issued, long spent, long movements) {
    }

    /** Packs sold of one pack type in the range. */
    public record PackSales(String packType, long packs, long creditsSpent) {
    }

    /** One day, every day of the range present. */
    public record Day(LocalDate day, long packsBought, long creditsIssued, long creditsSpent) {
    }
}
