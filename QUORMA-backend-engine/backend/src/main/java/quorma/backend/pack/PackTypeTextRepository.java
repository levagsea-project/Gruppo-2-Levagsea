package quorma.backend.pack;

import java.util.Collection;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface PackTypeTextRepository extends JpaRepository<PackTypeText, PackTypeText.Key> {

    List<PackTypeText> findByPackTypeCodeIn(Collection<String> codes);
}
