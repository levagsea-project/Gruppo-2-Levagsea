package quorma.backend.friend;

import java.time.Instant;

import jakarta.persistence.EmbeddedId;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

@Entity 
@Table (name = "user_blocks")
@Getter 
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class UserBlock {

    @EmbeddedId 
    private UserBlockId id;

    private Instant createdAt;

    public UserBlock(UserBlockId id) {
        this.id = id;
        this.createdAt = Instant.now();
    }

}
