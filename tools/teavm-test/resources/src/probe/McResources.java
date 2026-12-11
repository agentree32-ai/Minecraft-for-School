package probe;
import org.teavm.classlib.*;
/** Embeds the two data files bootstrap reads (private test build only). */
public class McResources implements ResourceSupplier {
  public String[] supplyResources(ResourceSupplierContext c) { return new String[] { "version.json", "assets/minecraft/lang/en_us.json" }; }
}
