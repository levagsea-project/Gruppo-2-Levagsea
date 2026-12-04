package quorma.backend.match;

/**
 * The rating points of a ranked series (2026-12-03-ranked-rating), with no database. Standard Elo with K = 32, where the
 * rating difference counts only up to 150. A series ended 2-0 weighs 20% more for both players. A draw is worth nothing
 * up to a difference of 10, then grows linearly to 30% of the favourite's loss at 150: the favourite loses it, the other
 * player gains it. The defender, who does not choose to play, gets half. Rounding is the last step.
 */
public final class RankedScoring {

    public static final int START = 1000;

    private static final int K = 32;
    private static final int MAX_DIFFERENCE = 150;
    private static final int DRAW_DEAD_ZONE = 10;
    private static final double DRAW_SHARE = 0.3;
    private static final double SWEEP = 1.2;
    private static final double DEFENDER = 0.5;

    /** The result of a series for the player whose points are asked. */
    public enum Result {
        WIN,
        DRAW,
        LOSS
    }

    private RankedScoring() {
    }

    /**
     * @param sweep    the series ended 2-0, after two games
     * @param defender the player was picked as the opponent and did not start the series
     * @return the points to add to {@code mine}, negative for points lost
     */
    public static int change(int mine, int theirs, Result result, boolean sweep, boolean defender) {
        int difference = Math.max(-MAX_DIFFERENCE, Math.min(MAX_DIFFERENCE, mine - theirs));
        double points = switch (result) {
            case WIN -> K * (1 - expected(difference));
            case LOSS -> -K * expected(difference);
            case DRAW -> draw(difference);
        };
        if (sweep && result != Result.DRAW) {
            points *= SWEEP;
        }
        if (defender) {
            points *= DEFENDER;
        }
        // half away from zero, so that a gain and the matching loss round the same way
        return (int) (Math.signum(points) * Math.round(Math.abs(points)));
    }

    private static double expected(int difference) {
        return 1 / (1 + Math.pow(10, -difference / 400.0));
    }

    private static double draw(int difference) {
        int distance = Math.abs(difference);
        if (distance <= DRAW_DEAD_ZONE) {
            return 0;
        }
        double most = DRAW_SHARE * K * expected(MAX_DIFFERENCE);
        double size = most * (distance - DRAW_DEAD_ZONE) / (MAX_DIFFERENCE - DRAW_DEAD_ZONE);
        return difference > 0 ? -size : size;
    }
}
