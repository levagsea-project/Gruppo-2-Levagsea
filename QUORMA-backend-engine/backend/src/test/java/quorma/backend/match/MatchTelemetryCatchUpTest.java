package quorma.backend.match;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.data.domain.Pageable;
import quorma.backend.common.ErrorCodes;
import quorma.backend.engine.EngineRouter;
import quorma.backend.engine.EngineUnavailableException;
import quorma.backend.telemetry.TelemetryAggregator;

/**
 * The telemetry catch-up with several engines: a series whose kept engine is stopped waits (not marked, tried again
 * once the engine is up); a series no engine can ever replay is marked handled; the current engine down stops the run.
 */
class MatchTelemetryCatchUpTest {

    private static final String OLD = "1.0.0-beta.1";

    private final MatchRepository matches = mock(MatchRepository.class);
    private final MatchSeriesRepository seriesRepo = mock(MatchSeriesRepository.class);
    private final ReplayService replays = mock(ReplayService.class);
    private final EngineRouter engines = mock(EngineRouter.class);
    private final TelemetryAggregator aggregator = mock(TelemetryAggregator.class);
    private final MatchTelemetryCatchUp catchUp = new MatchTelemetryCatchUp(matches, seriesRepo, replays, engines, aggregator,
            Duration.ofMinutes(2), 10);

    private final UUID seriesId = UUID.randomUUID();
    private final Match game = mock(Match.class);

    @BeforeEach
    void finishedSeriesOfAnOldVersion() {
        MatchSeries s = mock(MatchSeries.class);
        when(s.getStatus()).thenReturn(SeriesStatus.FINISHED);
        when(seriesRepo.findById(seriesId)).thenReturn(Optional.of(s));
        when(game.getId()).thenReturn(UUID.randomUUID());
        when(game.getEngineVersion()).thenReturn(OLD);
        when(matches.findBySeriesIdOrderByGameNumber(seriesId)).thenReturn(List.of(game));
    }

    private static ReplayUnavailableException refusal(boolean engineStopped) {
        return new ReplayUnavailableException(ErrorCodes.REPLAY_ENGINE_VERSION_MISMATCH, Map.of("engineVersion", OLD),
                Map.of(), engineStopped);
    }

    @Test
    void aSeriesWhoseKeptEngineIsStoppedWaitsForIt() {
        when(engines.keeps(OLD)).thenReturn(true);
        when(replays.rebuild(game)).thenThrow(refusal(true));

        catchUp.catchUp(seriesId);

        verify(aggregator, never()).markSkipped(anyList());
    }

    @Test
    void aSeriesOfAVersionWithNoEngineKeptIsMarkedHandled() {
        when(engines.keeps(OLD)).thenReturn(false);
        when(replays.rebuild(game)).thenThrow(refusal(true));

        catchUp.catchUp(seriesId);

        verify(aggregator).markSkipped(List.of(game.getId()));
    }

    @Test
    void aKeptEngineThatAnswersAsAnotherBuildIsMarkedHandledNotWaitedFor() {
        when(engines.keeps(OLD)).thenReturn(true);
        when(replays.rebuild(game)).thenThrow(refusal(false)); // up, but another rule pack: starting it again would not help

        catchUp.catchUp(seriesId);

        verify(aggregator).markSkipped(List.of(game.getId()));
    }

    @Test
    void theCurrentEngineDownStopsTheRun() {
        UUID later = UUID.randomUUID();
        when(matches.findSeriesIdsWithoutTelemetry(any(), any(Pageable.class))).thenReturn(List.of(seriesId, later));
        when(replays.rebuild(game)).thenThrow(new EngineUnavailableException("down"));

        catchUp.run();

        verify(matches, never()).findBySeriesIdOrderByGameNumber(later);
        verify(aggregator, never()).markSkipped(anyList());
    }
}
