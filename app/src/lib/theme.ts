// Kidd Coffee brand, same values as kiddcoffee.com.
export const C = {
  navy: "#0B2340",
  gold: "#C9A45C",
  goldDark: "#8A6D2B",
  cream: "#F5EEDF",
  pine: "#1E3B2E",
  ink: "#1E2A36",
  muted: "#4A5563",
  line: "#EFE6D3",
  border: "#D9CFBB",
  white: "#FFFFFF",
  error: "#9B2C2C",
};

export const F = {
  body: "Montserrat_400Regular",
  medium: "Montserrat_500Medium",
  semibold: "Montserrat_600SemiBold",
  bold: "Montserrat_700Bold",
  display: "DMSerifDisplay_400Regular",
};

export const money = (cents: number) => "$" + (cents / 100).toFixed(2);
