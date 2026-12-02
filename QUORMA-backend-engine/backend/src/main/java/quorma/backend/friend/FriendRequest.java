package quorma.backend.friend;

import java.time.Instant;
import java.util.UUID;

import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

@Entity 
@Table(name = "friends_request")
@Getter 
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class FriendRequest {
    @Id 
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    private UUID senderId;

    private UUID recipientId;

    @Enumerated(EnumType.STRING)
    @Setter 
    private FriendRequestStatus status;

    private Instant createdAt;

    @Setter 
    private Instant resolvedAt;

    @Version 
    private Long version;

    public FriendRequest(UUID senderId, UUID recipientId) {
        this.senderId = senderId;
        this.recipientId = recipientId;
        this.status = FriendRequestStatus.PENDING;
        this.createdAt = Instant.now();
    }
    

}
