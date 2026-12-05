package quorma.backend.match;

import static org.junit.jupiter.api.Assertions.assertEquals;

import org.junit.jupiter.api.Test;

/** The points of a ranked series, against the table agreed in 2026-12-03-ranked-rating. */
class RankedScoringTest {

    /** One row: rating difference, then sweep win, win, draw, loss, sweep loss. */
    private static void row(boolean defender, int difference, int sweepWin, int win, int draw, int loss, int sweepLoss) {
        int mine = 1000 + difference;
        String at = (defender ? "defender" : "attacker") + " at " + difference;
        assertEquals(sweepWin, RankedScoring.change(mine, 1000, RankedScoring.Result.WIN, true, defender), at);
        assertEquals(win, RankedScoring.change(mine, 1000, RankedScoring.Result.WIN, false, defender), at);
        assertEquals(draw, RankedScoring.change(mine, 1000, RankedScoring.Result.DRAW, false, defender), at);
        assertEquals(loss, RankedScoring.change(mine, 1000, RankedScoring.Result.LOSS, false, defender), at);
        assertEquals(sweepLoss, RankedScoring.change(mine, 1000, RankedScoring.Result.LOSS, true, defender), at);
    }

    @Test
    void theAttackerGetsTheWholePoints() {
        row(false, 150, 11, 9, -7, -23, -27);
        row(false, 100, 14, 12, -4, -20, -25);
        row(false, 50, 16, 14, -2, -18, -22);
        row(false, 10, 19, 16, 0, -16, -20);
        row(false, 0, 19, 16, 0, -16, -19);
        row(false, -10, 20, 16, 0, -16, -19);
        row(false, -50, 22, 18, 2, -14, -16);
        row(false, -100, 25, 20, 4, -12, -14);
        row(false, -150, 27, 23, 7, -9, -11);
    }

    @Test
    void theDefenderGetsHalfRoundedAfterHalving() {
        row(true, 150, 6, 5, -3, -11, -14);
        row(true, 100, 7, 6, -2, -10, -12);
        row(true, 50, 8, 7, -1, -9, -11);
        row(true, 0, 10, 8, 0, -8, -10);
        row(true, -50, 11, 9, 1, -7, -8);
        row(true, -100, 12, 10, 2, -6, -7);
        row(true, -150, 14, 11, 3, -5, -6);
    }

    @Test
    void pastOneHundredAndFiftyTheDifferenceChangesNothing() {
        row(false, 500, 11, 9, -7, -23, -27);
        row(false, -500, 27, 23, 7, -9, -11);
    }
}
