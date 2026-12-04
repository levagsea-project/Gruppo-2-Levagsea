package quorma.backend.pack;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;
import org.hibernate.annotations.Generated;
import org.hibernate.generator.EventType;
import org.springframework.data.domain.Persistable;

/**
 * The opening of a bought pack (immutable row, at most one per purchase): the snapshot its cards were drawn from. A
 * purchase with no opening is a pack the player has not opened yet.
 */
@Entity
@Table(name = "pack_openings")
@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class PackOpening implements Persistable<UUID> {

    @Id
    private UUID packId;

    private String faction;

    private UUID snapshotId;

    @Generated(event = EventType.INSERT)
    @Column(insertable = false, updatable = false)
    private Instant openedAt;

    public PackOpening(UUID packId, String faction, UUID snapshotId) {
        this.packId = packId;
        this.faction = faction;
        this.snapshotId = snapshotId;
    }

    @Override
    public UUID getId() {
        return packId;
    }

    /** Always a new row: the id is the purchase's, assigned by us, so save() must insert, never look for one to merge. */
    @Override
    public boolean isNew() {
        return openedAt == null;
    }
}
