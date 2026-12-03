package quorma.backend.site;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * Keeps the contact messages small and the personal data short-lived: a handled message goes
 * {@code contact.retention.handled-days} days after it was handled (90 by default) and a message nobody handled
 * {@code contact.retention.new-days} days after it arrived (365). 0 keeps that kind forever. A failure is logged and
 * the next run tries again.
 */
@Component
public class ContactRetentionJob {

    private static final Logger LOG = LoggerFactory.getLogger(ContactRetentionJob.class);

    private final ContactService contact;
    private final int handledDays;
    private final int newDays;

    public ContactRetentionJob(ContactService contact,
                               @Value("${contact.retention.handled-days:90}") int handledDays,
                               @Value("${contact.retention.new-days:365}") int newDays) {
        this.contact = contact;
        this.handledDays = handledDays;
        this.newDays = newDays;
    }

    @Scheduled(fixedDelayString = "${contact.retention.interval:PT6H}",
            initialDelayString = "${contact.retention.initial-delay:PT2M}")
    public void run() {
        try {
            int deleted = contact.purge(handledDays, newDays);
            if (deleted > 0) {
                LOG.info("contact retention: {} message(s) deleted", deleted);
            }
        } catch (RuntimeException e) {
            LOG.warn("contact retention failed, will try again", e);
        }
    }
}
