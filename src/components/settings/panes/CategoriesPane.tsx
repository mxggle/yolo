import { CategoryManager } from "../CategoryManager";
import { SettingsCard } from "../SettingsControls";

export function CategoriesPane() {
  return (
    <SettingsCard>
      <CategoryManager />
    </SettingsCard>
  );
}
