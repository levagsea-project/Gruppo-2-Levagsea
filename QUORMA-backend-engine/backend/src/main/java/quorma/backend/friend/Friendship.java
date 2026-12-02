package quorma.backend.friend;

import java.time.Instant;

import jakarta.persistence.EmbeddedId;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

@Entity 
@Table (name = "friendship")
@Getter 
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class Friendship {

    @EmbeddedId
    private FriendshipId id;

    private Instant createdAt;

    public Friendship(FriendshipId id) {
        this.id = id;
        this.createdAt = Instant.now();
    }
    

}
