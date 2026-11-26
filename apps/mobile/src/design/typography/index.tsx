import { createContext, useContext, type PropsWithChildren } from "react";
import {
  useFonts,
  Quicksand_400Regular,
  Quicksand_600SemiBold,
  Quicksand_700Bold,
} from "@expo-google-fonts/quicksand";
const FontContext = createContext(false);
const FontErrorContext = createContext<Error | null>(null);
export function TypographyProvider({ children }: PropsWithChildren) {
  const [loaded, error] = useFonts({
    NippoRegular: require("../../../assets/fonts/Nippo-Regular.ttf"),
    Quicksand_400Regular,
    Quicksand_600SemiBold,
    Quicksand_700Bold,
  });
  // Bundled fonts; system fallback remains usable while loading or on failure.
  return (
    <FontErrorContext.Provider value={error}>
      <FontContext.Provider value={loaded}>{children}</FontContext.Provider>
    </FontErrorContext.Provider>
  );
}
export const useBrandFonts = () => useContext(FontContext);
export const useBrandFontError = () => useContext(FontErrorContext);
