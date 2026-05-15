// Simulation engine for football match outcomes using Poisson distribution.
// Expected goals are derived from team attack/defense ratings and home advantage,
// mirroring the Dixon-Coles approach used in real sports analytics.

export interface TeamData {
  id: number;
  name: string;
  rating: number;
  attackRating: number;
  defenseRating: number;
  homeAdvantage: number;
}

export interface MatchEvent {
  minute: number;
  type: "goal" | "yellow_card" | "red_card";
  teamId: number;
  teamName: string;
}

export interface MatchStats {
  homePossession: number;
  awayPossession: number;
  homeShotsOnTarget: number;
  awayShotsOnTarget: number;
  homeCorners: number;
  awayCorners: number;
}

export interface SimulationResult {
  homeScore: number;
  awayScore: number;
  events: MatchEvent[];
  stats: MatchStats;
}

export interface MatchOdds {
  homeWin: number;
  draw: number;
  awayWin: number;
  over25: number;
  under25: number;
}

// Knuth's algorithm for sampling from a Poisson distribution
function poissonRandom(lambda: number): number {
  if (lambda <= 0) return 0;
  const L = Math.exp(-Math.min(lambda, 20));
  let k = 0;
  let p = 1;
  do {
    k++;
    p *= Math.random();
  } while (p > L);
  return k - 1;
}

// Poisson probability mass function using log-space arithmetic for stability
function poissonPMF(k: number, lambda: number): number {
  if (k < 0 || lambda <= 0) return 0;
  let logResult = -lambda + k * Math.log(lambda);
  for (let i = 1; i <= k; i++) logResult -= Math.log(i);
  return Math.exp(logResult);
}

// Expected goals model: strength ratio × home advantage × average goals baseline
function getExpectedGoals(
  homeTeam: TeamData,
  awayTeam: TeamData
): [number, number] {
  const avgGoals = 1.35;
  const homeExpected =
    (homeTeam.attackRating / awayTeam.defenseRating) *
    homeTeam.homeAdvantage *
    avgGoals;
  const awayExpected =
    (awayTeam.attackRating / homeTeam.defenseRating) * avgGoals;
  return [homeExpected, awayExpected];
}

function randomMinute(min = 1, max = 90): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

export function simulateMatch(
  homeTeam: TeamData,
  awayTeam: TeamData
): SimulationResult {
  const [homeExpected, awayExpected] = getExpectedGoals(homeTeam, awayTeam);

  const homeScore = poissonRandom(homeExpected);
  const awayScore = poissonRandom(awayExpected);

  const events: MatchEvent[] = [];

  for (let i = 0; i < homeScore; i++) {
    events.push({
      minute: randomMinute(),
      type: "goal",
      teamId: homeTeam.id,
      teamName: homeTeam.name,
    });
  }
  for (let i = 0; i < awayScore; i++) {
    events.push({
      minute: randomMinute(),
      type: "goal",
      teamId: awayTeam.id,
      teamName: awayTeam.name,
    });
  }

  // Yellow cards: 2–6 per match
  const yellowCount = Math.floor(Math.random() * 5) + 2;
  for (let i = 0; i < yellowCount; i++) {
    const team = Math.random() < 0.5 ? homeTeam : awayTeam;
    events.push({
      minute: randomMinute(),
      type: "yellow_card",
      teamId: team.id,
      teamName: team.name,
    });
  }

  // Red card: ~10% chance, never in first 20 minutes
  if (Math.random() < 0.1) {
    const team = Math.random() < 0.5 ? homeTeam : awayTeam;
    events.push({
      minute: randomMinute(20, 90),
      type: "red_card",
      teamId: team.id,
      teamName: team.name,
    });
  }

  events.sort((a, b) => a.minute - b.minute);

  // Possession: weighted by overall rating × home advantage
  const homeStrength = homeTeam.rating * homeTeam.homeAdvantage;
  const awayStrength = awayTeam.rating;
  const totalStrength = homeStrength + awayStrength;
  const homePossession = Math.round((homeStrength / totalStrength) * 100);

  const stats: MatchStats = {
    homePossession,
    awayPossession: 100 - homePossession,
    homeShotsOnTarget: homeScore + Math.floor(Math.random() * 5) + 1,
    awayShotsOnTarget: awayScore + Math.floor(Math.random() * 4) + 1,
    homeCorners: Math.floor(Math.random() * 8) + 2,
    awayCorners: Math.floor(Math.random() * 7) + 1,
  };

  return { homeScore, awayScore, events, stats };
}

// Analytically compute win/draw/loss and over-under probabilities from Poisson
export function calculateOdds(
  homeTeam: TeamData,
  awayTeam: TeamData
): MatchOdds {
  const [homeExpected, awayExpected] = getExpectedGoals(homeTeam, awayTeam);

  let homeWinProb = 0;
  let drawProb = 0;
  let awayWinProb = 0;
  let over25Prob = 0;

  const maxGoals = 10;
  for (let h = 0; h <= maxGoals; h++) {
    for (let a = 0; a <= maxGoals; a++) {
      const prob = poissonPMF(h, homeExpected) * poissonPMF(a, awayExpected);
      if (h > a) homeWinProb += prob;
      else if (h === a) drawProb += prob;
      else awayWinProb += prob;
      // Over 2.5 means total goals >= 3
      if (h + a > 2) over25Prob += prob;
    }
  }

  const under25Prob = 1 - over25Prob;

  // Convert true probability to decimal odds with 5% house margin
  const houseEdge = 1.05;
  const toOdds = (p: number): number =>
    Math.max(1.01, Math.round((1 / (p * houseEdge)) * 100) / 100);

  return {
    homeWin: toOdds(homeWinProb),
    draw: toOdds(drawProb),
    awayWin: toOdds(awayWinProb),
    over25: toOdds(over25Prob),
    under25: toOdds(under25Prob),
  };
}

// Determine if a bet won given a match result
export function resolveBet(
  betType: string,
  homeScore: number,
  awayScore: number
): boolean {
  switch (betType) {
    case "home_win":
      return homeScore > awayScore;
    case "away_win":
      return awayScore > homeScore;
    case "draw":
      return homeScore === awayScore;
    case "over_2_5":
      return homeScore + awayScore >= 3;
    case "under_2_5":
      return homeScore + awayScore <= 2;
    default:
      return false;
  }
}
