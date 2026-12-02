package quorma.backend.friend;

import java.util.List;
import java.util.UUID;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface FriendshipRepository extends JpaRepository<Friendship, FriendshipId> {

    @Query("select f from Friendship f where f.id.userAId = :me or f.id.userBId = :me")
    List<Friendship> findAllOf(@Param("me") UUID me);

    @Query("select count(f) from Friendship f where f.id.userAId = :me or f.id.userBId = :me")
    long countOf(@Param("me") UUID me);
}
