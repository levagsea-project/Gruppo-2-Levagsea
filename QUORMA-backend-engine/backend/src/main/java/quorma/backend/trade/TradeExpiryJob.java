package quorma.backend.trade;

import java.time.Duration;
import java.time.Instant;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/** Cancels trades that stayed PENDING for too long, without adding states to the enum. */
@Component
public class TradeExpiryJob {

    private static final Logger LOG = LoggerFactory.getLogger(TradeExpiryJob.class);

    private final TradeService trades;
    private final Duration maxAge;

    public TradeExpiryJob(TradeService trades, @Value("${trade.expiry.max-age:P7D}") Duration maxAge) {
        this.trades = trades;
        this.maxAge = maxAge;
    }

    @Scheduled(fixedDelayString = "${trade.expiry.interval:PT1H}",
            initialDelayString = "${trade.expiry.interval:PT1H}")
    public void run() {
        int n = trades.expirePending(Instant.now().minus(maxAge));
        if (n > 0) {
            LOG.info("cancelled {} trade(s) pending for more than {}", n, maxAge);
        }
    }
}
