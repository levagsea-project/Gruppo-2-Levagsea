package quorma.backend.friend;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface FriendRequestRepository extends JpaRepository<FriendRequest, UUID> {

    Optional<FriendRequest> findBySenderIdAndRecipientIdAndStatus(UUID senderId, UUID recipientId, FriendRequestStatus status);
    
    List<FriendRequest> findByRecipientIdAndStatusOrderByCreatedAtDesc(UUID recipientId, FriendRequestStatus status);

    List<FriendRequest> findBySenderIdAndStatusOrderByCreatedAtDesc(UUID senderId, FriendRequestStatus status);
    
    long countBySenderIdAndStatus(UUID senderId, FriendRequestStatus status);

    /** Request in either direction between two players. */

    @Query("""
        select r from FriendRequest r
               where r.status = :status 
               and ((r.senderId = :a and r.recipientId = :b) or (r.senderId = :b and r.recipientId = :a))
               """)
    List<FriendRequest> findBetween(@Param("a") UUID a, @Param("b") UUID b,
                                    @Param("status") FriendRequestStatus status);
}
