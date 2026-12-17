export const TRAIN_LINE_TO_URL_MAP: Record<string, string> = {
  /** 8th Ave */
  A: "https://api-endpoint.mta.info/Dataservice/mtagtfsfeeds/nyct%2Fgtfs-ace",
  C: "https://api-endpoint.mta.info/Dataservice/mtagtfsfeeds/nyct%2Fgtfs-ace",
  E: "https://api-endpoint.mta.info/Dataservice/mtagtfsfeeds/nyct%2Fgtfs-ace",

  /** 6th Ave */
  B: "https://api-endpoint.mta.info/Dataservice/mtagtfsfeeds/nyct%2Fgtfs-bdfm",
  D: "https://api-endpoint.mta.info/Dataservice/mtagtfsfeeds/nyct%2Fgtfs-bdfm",
  F: "https://api-endpoint.mta.info/Dataservice/mtagtfsfeeds/nyct%2Fgtfs-bdfm",
  M: "https://api-endpoint.mta.info/Dataservice/mtagtfsfeeds/nyct%2Fgtfs-bdfm",

  /** BK/QNZ Crosstown */
  G: "https://api-endpoint.mta.info/Dataservice/mtagtfsfeeds/nyct%2Fgtfs-g",

  /** BMT Broad St. / Jamaica Ave. */
  J: "https://api-endpoint.mta.info/Dataservice/mtagtfsfeeds/nyct%2Fgtfs-jz",
  Z: "https://api-endpoint.mta.info/Dataservice/mtagtfsfeeds/nyct%2Fgtfs-jz",

  /** BMT Broadway */
  N: "https://api-endpoint.mta.info/Dataservice/mtagtfsfeeds/nyct%2Fgtfs-nqrw",
  Q: "https://api-endpoint.mta.info/Dataservice/mtagtfsfeeds/nyct%2Fgtfs-nqrw",
  R: "https://api-endpoint.mta.info/Dataservice/mtagtfsfeeds/nyct%2Fgtfs-nqrw",
  W: "https://api-endpoint.mta.info/Dataservice/mtagtfsfeeds/nyct%2Fgtfs-nqrw",

  /** Canarsie */
  L: "https://api-endpoint.mta.info/Dataservice/mtagtfsfeeds/nyct%2Fgtfs-l",

  /** IRT Land */
  1: "https://api-endpoint.mta.info/Dataservice/mtagtfsfeeds/nyct%2Fgtfs",
  2: "https://api-endpoint.mta.info/Dataservice/mtagtfsfeeds/nyct%2Fgtfs",
  3: "https://api-endpoint.mta.info/Dataservice/mtagtfsfeeds/nyct%2Fgtfs",
  4: "https://api-endpoint.mta.info/Dataservice/mtagtfsfeeds/nyct%2Fgtfs",
  5: "https://api-endpoint.mta.info/Dataservice/mtagtfsfeeds/nyct%2Fgtfs",
  6: "https://api-endpoint.mta.info/Dataservice/mtagtfsfeeds/nyct%2Fgtfs",
  7: "https://api-endpoint.mta.info/Dataservice/mtagtfsfeeds/nyct%2Fgtfs"
}

export const TRAIN_LINE_TO_COLOR: Record<string, string> = {
  // Dark Blue
  A: "#081df7",
  C: "#081df7",
  E: "#081df7",
  
  // Orange
  B: "#f89407",
  D: "#f89407",
  F: "#f89407",
  M: "#f89407",

  // Light Green
  G: "#adff00",

  // Yellow
  N: "#eeff00",
  Q: "#eeff00",
  R: "#eeff00",
  W: "#eeff00",

  // Brown
  J: "#704901",
  Z: "#704901",

  // Light Grey
  L: "#b3b3b3",

  // Slightly Darker Grey 
  S: "#878787",

  // Red 
  1: "#ff0300",
  2: "#ff0300",
  3: "#ff0300",

  // Green 
  4: "#00ae13",
  5: "#00ae13",
  6: "#00ae13",

  // Deep Pink
  7: "#ff00df",
}

/** Slightly darker versions of the colors above */
export const TRAIN_LINE_TO_DIVIDER_COLOR: Record<string, string> = {
  A: "#081df7",
  C: "#081df7",
  E: "#081df7",

  B: "#a56305",
  D: "#a56305",
  F: "#a56305",
  M: "#a56305",

  G: "#73a900",

  N: "#96a100",
  Q: "#96a100",
  R: "#96a100",
  W: "#96a100",

  J: "#704901",
  Z: "#704901",

  L: "#b3b3b3",
  S: "#b3b3b3",

  1: "#9e0200",
  2: "#9e0200",
  3: "#9e0200",

  4: "#00680c",
  5: "#00680c",
  6: "#00680c",

  7: "#8d007b",
}

// Usual terminals by MTA platform suffix, used when predictions are mixed or absent.
export const TRAIN_LINE_TO_TERMINATING_STOPS: Record<string, { N: string; S: string }> = {
  A: { N: "Inwood 207th St", S: "Queens" },
  B: { N: "Bedford Park Blvd", S: "Brighton Beach" },
  C: { N: "168 St", S: "Euclid Av" },
  D: { N: "Norwood-205 St", S: "Coney Island-Stillwell Av" },
  E: { N: "Jamaica Center-Parsons/Archer", S: "World Trade Center" },
  F: { N: "Jamaica-179 St", S: "Coney Island-Stillwell Av" },
  G: { N: "Court Sq", S: "Church Av" },
  J: { N: "Jamaica Center-Parsons/Archer", S: "Broad St" },
  L: { N: "8 Av", S: "Canarsie-Rockaway Pkwy" },
  M: { N: "Forest Hills-71 Av", S: "Middle Village-Metropolitan Av" },
  N: { N: "Astoria-Ditmars Blvd", S: "Coney Island-Stillwell Av" },
  Q: { N: "96 St", S: "Coney Island-Stillwell Av" },
  R: { N: "Forest Hills-71 Av", S: "Bay Ridge-95 St" },
  W: { N: "Astoria-Ditmars Blvd", S: "Whitehall St-South Ferry" },
  Z: { N: "Jamaica Center-Parsons/Archer", S: "Broad St" },
  1: { N: "Van Cortlandt Park-242 St", S: "South Ferry" },
  2: { N: "Wakefield-241 St", S: "Flatbush Av-Brooklyn College" },
  3: { N: "Harlem-148 St", S: "New Lots Av" },
  4: { N: "Woodlawn", S: "Crown Hts-Utica Av" },
  5: { N: "Eastchester-Dyre Av", S: "Flatbush Av-Brooklyn College" },
  6: { N: "Pelham Bay Park", S: "Brooklyn Bridge-City Hall" },
  7: { N: "Flushing-Main St", S: "34 St-Hudson Yards" },
};

// Strips out N/S from the stop code
export const getGeneralStopId = (fullStopId: string) => {
  return fullStopId.slice(0, 3);
}
