/**
 * Theme accessor for the mobile app — re-exports the shared design tokens and
 * adds layout helpers. Components consume these, never hardcoded values.
 */
import theme, { palette } from '../../../packages/design-system/src/index';

export const spacing = theme.spacing;
export const radius = theme.radius;
export const colors = theme.colors;
export const fonts = theme.fonts;
export const typeScale = theme.typeScale;
export { palette, theme };
export default theme;

/** Standard screen padding */
export const screenPadding = {
  paddingVertical: theme.spacing.lg,
  paddingHorizontal: theme.spacing.lg,
};

export const card = {
  backgroundColor: theme.colors.surface,
  borderRadius: theme.radius.lg,
  borderWidth: 1,
  borderColor: theme.colors.border,
  padding: theme.spacing.lg,
};
