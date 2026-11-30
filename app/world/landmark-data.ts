import { GABTOLI_BUS_TERMINAL, SAYEDABAD_BUS_TERMINAL, TEJGAON_AIRPORT } from "./ground-infrastructure";
import { registerPlaceNames } from "../i18n";
import { LANDMARK_MODULES, type LandmarkModuleKey } from "../landmarks";
import type { LandmarkModule } from "../landmarks/kit";

type AreaLandmark = {
  label: string;
  shortLabel: string;
  lat: number;
  lon: number;
  altitude: number;
  heading: number;
  minimap?: boolean;
};
type WaterLandmark = {
  label: string;
  shortLabel: string;
  lat: number;
  lon: number;
  minimap?: boolean;
};
export type DhakaLandmark = AreaLandmark & {
  kind:
    | "church"
    | "bashundhara-city"
    | "amphitheatre"
    | "police-plaza"
    | "brac"
    | "hotel"
    | "parliament"
    | "lalbagh-fort"
    | "ahsan-manzil"
    | "shaheed-minar"
    | "curzon-hall"
    | "baitul-mukarram"
    | "bangladesh-bank"
    | "airport"
    | "ramna-park"
    | "suhrawardy-udyan"
    | "rabindra-sarobar"
    | "baldha-garden"
    | "botanical-garden"
    | "national-zoo"
    | "national-museum"
    | "liberation-museum"
    | "military-museum"
    | "science-museum"
    | "shishu-park"
    | "shishu-mela"
    | "novo-theatre"
    | "dhaka-medical"
    | "sher-e-bangla-stadium"
    | "zia-udyan"
    | "sat-gambuj-mosque"
    | "dhakeshwari-temple"
    | "aparajeyo-bangla"
    | "star-mosque"
    | "kamalapur-station"
    | "bcfcc"
    | "jamuna-future-park"
    | "hatirjheel-bridge"
    | "kuril-flyover"
    | "gulshan-central-mosque"
    | "army-stadium"
    | "tsc-raju"
    | "doyel-chattar"
    | "shapla-chattar"
    | "three-leaders-mausoleum"
    | "hussaini-dalan"
    | "sadarghat-terminal"
    | "supreme-court"
    | "national-stadium"
    | "rayer-bazar-memorial"
    | "air-force-museum"
    | "sonargaon-hotel"
    | "pm-office"
    | "armenian-church"
    | "bahadur-shah-park"
    | "rose-garden-palace"
    | "tejgaon-airport"
    | "sayedabad-bus-terminal"
    | "gabtoli-bus-terminal"
    // Landmarks that live in their own files: app/landmarks/<key>.ts.
    | LandmarkModuleKey;
};
export type LandmarkModuleStats = { triangles: number; drawCalls: number; budget: number; error?: string };
export const AREA_LANDMARKS: AreaLandmark[] = [
  { label: "Moghbazar", shortLabel: "MOG", lat: 23.75096, lon: 90.40489, altitude: 44, heading: Math.PI },
  { label: "Tejgaon I/A", shortLabel: "TEJ", lat: 23.76535, lon: 90.40062, altitude: 58, heading: Math.PI / 2 },
  { label: "Niketan", shortLabel: "NIK", lat: 23.77485, lon: 90.41017, altitude: 62, heading: 0, minimap: true },
  { label: "Gulshan 1", shortLabel: "GUL", lat: 23.77512, lon: 90.41607, altitude: 78, heading: -Math.PI / 2 },
  { label: "Badda Link Road", shortLabel: "BAD", lat: 23.77157, lon: 90.42045, altitude: 46, heading: -Math.PI / 2 },
  { label: "Rampura Bridge", shortLabel: "RAM", lat: 23.76863, lon: 90.42245, altitude: 36, heading: Math.PI },
  { label: "Karwan Bazar", shortLabel: "KAR", lat: 23.75144, lon: 90.39706, altitude: 56, heading: Math.PI / 2 },
  { label: "Banglamotor", shortLabel: "BNG", lat: 23.74588, lon: 90.39477, altitude: 52, heading: Math.PI / 2, minimap: true },
  { label: "Malibagh", shortLabel: "MAL", lat: 23.74991, lon: 90.41326, altitude: 48, heading: Math.PI },
  { label: "Mohakhali", shortLabel: "MOH", lat: 23.77923, lon: 90.3989, altitude: 66, heading: Math.PI / 2 },
  { label: "Banani", shortLabel: "BAN", lat: 23.79318, lon: 90.40804, altitude: 74, heading: 0, minimap: true },
  { label: "Gulshan 2", shortLabel: "GU2", lat: 23.79483, lon: 90.41424, altitude: 86, heading: 0, minimap: true },
  { label: "Merul Badda", shortLabel: "MER", lat: 23.77166, lon: 90.42539, altitude: 44, heading: -Math.PI / 2 },
  { label: "Aftabnagar", shortLabel: "AFT", lat: 23.76562, lon: 90.42931, altitude: 42, heading: -Math.PI / 2, minimap: true },
  { label: "Banasree", shortLabel: "BNS", lat: 23.76294, lon: 90.43415, altitude: 46, heading: Math.PI, minimap: true },
  { label: "Dhanmondi", shortLabel: "DMD", lat: 23.75354, lon: 90.37031, altitude: 52, heading: Math.PI / 2, minimap: true },
  { label: "Farmgate", shortLabel: "FRM", lat: 23.75904, lon: 90.38711, altitude: 64, heading: Math.PI / 2 },
  { label: "Shahbagh", shortLabel: "SHB", lat: 23.73734, lon: 90.39617, altitude: 45, heading: Math.PI / 2, minimap: true },
  { label: "Ramna", shortLabel: "RMN", lat: 23.73297, lon: 90.40113, altitude: 38, heading: Math.PI },
  { label: "Motijheel", shortLabel: "MTJ", lat: 23.72726, lon: 90.4212, altitude: 96, heading: -Math.PI / 2, minimap: true },
  { label: "Khilgaon", shortLabel: "KHL", lat: 23.75065, lon: 90.42328, altitude: 50, heading: Math.PI },
  { label: "Agargaon", shortLabel: "AGR", lat: 23.77843, lon: 90.38005, altitude: 66, heading: Math.PI / 2, minimap: true },
  { label: "Baridhara", shortLabel: "BRD", lat: 23.80336, lon: 90.42026, altitude: 76, heading: 0, minimap: true },
  { label: "Kuril", shortLabel: "KRL", lat: 23.81814, lon: 90.42213, altitude: 68, heading: 0 },
  { label: "Bashundhara R/A", shortLabel: "BSR", lat: 23.81893, lon: 90.43682, altitude: 82, heading: -Math.PI / 2, minimap: true },
  { label: "Mohammadpur", shortLabel: "MHP", lat: 23.76541, lon: 90.35872, altitude: 54, heading: Math.PI / 2, minimap: true },
  { label: "Mirpur 1", shortLabel: "MR1", lat: 23.79807, lon: 90.35318, altitude: 58, heading: Math.PI / 2 },
  { label: "Mirpur 10", shortLabel: "MR10", lat: 23.80673, lon: 90.36856, altitude: 64, heading: Math.PI / 2, minimap: true },
  { label: "Pallabi", shortLabel: "PLB", lat: 23.82535, lon: 90.36631, altitude: 56, heading: 0 },
  { label: "Dhaka Cantonment", shortLabel: "CAN", lat: 23.82191, lon: 90.39112, altitude: 62, heading: 0 },
  { label: "Uttara", shortLabel: "UTR", lat: 23.87532, lon: 90.39679, altitude: 68, heading: 0, minimap: true },
  { label: "Uttara Sector 3", shortLabel: "US3", lat: 23.86894, lon: 90.40224, altitude: 58, heading: 0 },
  { label: "Diabari", shortLabel: "DBR", lat: 23.88566, lon: 90.37641, altitude: 60, heading: 0, minimap: true },
  { label: "Purbachal", shortLabel: "PUR", lat: 23.83611, lon: 90.49069, altitude: 48, heading: -Math.PI / 2, minimap: true },
  { label: "Demra", shortLabel: "DEM", lat: 23.72432, lon: 90.49338, altitude: 48, heading: -Math.PI / 2, minimap: true },
  { label: "Jatrabari", shortLabel: "JAT", lat: 23.71052, lon: 90.43491, altitude: 58, heading: Math.PI },
  { label: "Old Dhaka", shortLabel: "OLD", lat: 23.71039, lon: 90.40744, altitude: 54, heading: Math.PI, minimap: true },
  { label: "Lalbagh", shortLabel: "LAL", lat: 23.71825, lon: 90.38809, altitude: 46, heading: Math.PI, minimap: true },
  { label: "Sadarghat", shortLabel: "SDR", lat: 23.70615, lon: 90.41124, altitude: 38, heading: Math.PI },
  { label: "Kamrangirchar", shortLabel: "KAM", lat: 23.71603, lon: 90.36531, altitude: 42, heading: Math.PI },
  { label: "Keraniganj", shortLabel: "KER", lat: 23.69796, lon: 90.38509, altitude: 44, heading: Math.PI, minimap: true },
  { label: "Hazaribagh", shortLabel: "HAZ", lat: 23.7320, lon: 90.3684, altitude: 46, heading: Math.PI },
  { label: "Gulistan", shortLabel: "GLS", lat: 23.7240, lon: 90.4110, altitude: 62, heading: Math.PI },
  { label: "Wari", shortLabel: "WAR", lat: 23.7167, lon: 90.4167, altitude: 54, heading: Math.PI, minimap: true },
  { label: "Gendaria", shortLabel: "GEN", lat: 23.7058, lon: 90.4295, altitude: 48, heading: Math.PI },
  { label: "Sutrapur", shortLabel: "SUT", lat: 23.7065, lon: 90.4169, altitude: 44, heading: Math.PI },
  { label: "Gabtoli", shortLabel: "GAB", lat: 23.7795, lon: 90.3475, altitude: 42, heading: Math.PI / 2, minimap: true },
  { label: "Shyamoli", shortLabel: "SHY", lat: 23.7744, lon: 90.3654, altitude: 52, heading: Math.PI / 2 },
  { label: "Kallyanpur", shortLabel: "KLP", lat: 23.7813, lon: 90.3570, altitude: 50, heading: Math.PI / 2 },
  { label: "Mirpur DOHS", shortLabel: "MDH", lat: 23.8370, lon: 90.3694, altitude: 52, heading: 0 },
  { label: "Bashabo", shortLabel: "BAS", lat: 23.7407, lon: 90.4296, altitude: 50, heading: -Math.PI / 2 },
  { label: "Mugda", shortLabel: "MUG", lat: 23.7317, lon: 90.4347, altitude: 50, heading: -Math.PI / 2 },
  { label: "Shyampur", shortLabel: "SYP", lat: 23.6850, lon: 90.4465, altitude: 42, heading: Math.PI },
  { label: "Tongi", shortLabel: "TNG", lat: 23.8915, lon: 90.4023, altitude: 46, heading: 0, minimap: true },
  { label: "Ashulia", shortLabel: "ASH", lat: 23.8975, lon: 90.3243, altitude: 40, heading: 0, minimap: true },
  { label: "Korail", shortLabel: "KOR", lat: 23.7846, lon: 90.4095, altitude: 30, heading: Math.PI / 2 },
];
export const WATER_LANDMARKS: WaterLandmark[] = [
  { label: "Hatirjheel Lake", shortLabel: "HJL", lat: 23.77051, lon: 90.41635, minimap: true },
  { label: "Dhanmondi Lake", shortLabel: "DHL", lat: 23.74608, lon: 90.37506, minimap: true },
  { label: "Gulshan Lake", shortLabel: "GLL", lat: 23.79308, lon: 90.41693 },
  { label: "Buriganga River", shortLabel: "BUR", lat: 23.70396, lon: 90.39277, minimap: true },
  { label: "Turag River", shortLabel: "TUR", lat: 23.80258, lon: 90.33982, minimap: true },
  { label: "Tongi Khal", shortLabel: "TON", lat: 23.87524, lon: 90.38187, minimap: true },
  { label: "Balu River", shortLabel: "BAL", lat: 23.78091, lon: 90.49525, minimap: true },
  { label: "Shitalakshya River", shortLabel: "SHI", lat: 23.71674, lon: 90.51805, minimap: true },
];
export const DHAKA_LANDMARKS: DhakaLandmark[] = [
  { label: "Holy Rosary Church", shortLabel: "HRC", lat: 23.7589, lon: 90.39231, altitude: 29, heading: Math.PI / 2, kind: "church" },
  { label: "Bashundhara City", shortLabel: "BSC", lat: 23.751142, lon: 90.3906411, altitude: 135, heading: Math.PI / 2, kind: "bashundhara-city" },
  // OSM theatre way 1065574904. The red stage disk is at the east lake tip and
  // the seat fans face it, so the audience looks east (bearing 95°).
  { label: "Hatirjheel Amphitheatre", shortLabel: "HJA", lat: 23.771154, lon: 90.413435, altitude: 14, heading: 1.48, kind: "amphitheatre" },
  { label: "Police Plaza Concord", shortLabel: "PPC", lat: 23.772911, lon: 90.4161391, altitude: 78, heading: 0, kind: "police-plaza" },
  { label: "BRAC Centre", shortLabel: "BRC", lat: 23.7799167, lon: 90.4101944, altitude: 81, heading: Math.PI / 2, kind: "brac" },
  { label: "Four Points by Sheraton", shortLabel: "FPS", lat: 23.7943691, lon: 90.413838, altitude: 112, heading: 0, kind: "hotel" },
  { label: "Jatiya Sangsad Bhaban", shortLabel: "JSB", lat: 23.7622884, lon: 90.3785482, altitude: 46, heading: Math.PI, kind: "parliament", minimap: true },
  { label: "Lalbagh Fort", shortLabel: "LBF", lat: 23.718843, lon: 90.3881528, altitude: 18, heading: Math.PI, kind: "lalbagh-fort", minimap: true },
  { label: "Ahsan Manzil", shortLabel: "AHM", lat: 23.7084768, lon: 90.4055988, altitude: 34, heading: 0, kind: "ahsan-manzil", minimap: true },
  { label: "Central Shaheed Minar", shortLabel: "CSM", lat: 23.7272114, lon: 90.3966368, altitude: 16, heading: Math.PI, kind: "shaheed-minar" },
  { label: "Curzon Hall", shortLabel: "CRZ", lat: 23.7273259, lon: 90.4019331, altitude: 28, heading: Math.PI, kind: "curzon-hall" },
  { label: "Baitul Mukarram", shortLabel: "BTM", lat: 23.7294725, lon: 90.412617, altitude: 72, heading: Math.PI, kind: "baitul-mukarram", minimap: true },
  // The 31-storey tower is OSM way 498175910 (46 × 26 m, long side E–W).
  { label: "Bangladesh Bank Tower", shortLabel: "BBT", lat: 23.726443, lon: 90.423328, altitude: 118, heading: 0, kind: "bangladesh-bank", minimap: true },
  // Runway 14/32 (OSM way 13858653) runs at bearing 144°, so local +Z points down
  // it to the SE; the terminals stand 850–1300 m to its NE (local +X).
  { label: "Hazrat Shahjalal Airport", shortLabel: "DAC", lat: 23.845004, lon: 90.396455, altitude: 50, heading: 0.628, kind: "airport", minimap: true },
  // Iconic Dhaka parks, gardens, zoo, museums & children's parks
  // Ramna Batamul, the Pohela Boishakh fig (OSM node 3014838436); its stage
  // looks ESE (120°) over the festival lawn.
  { label: "Ramna Park", shortLabel: "RMP", lat: 23.735685, lon: 90.401354, altitude: 20, heading: 1.047, kind: "ramna-park", minimap: true },
  // Swadhinata Stambha (OSM 447734739) at the south end of the museum-roof plaza,
  // which runs NNW (bearing 349°) between the arms of the lake.
  { label: "Suhrawardy Udyan", shortLabel: "SUD", lat: 23.733461, lon: 90.398528, altitude: 54, heading: -2.95, kind: "suhrawardy-udyan" },
  // Stage centre on the west shore of Dhanmondi Lake; the tiers face WNW (bearing 280°).
  { label: "Rabindra Sarobar", shortLabel: "RBS", lat: 23.745262, lon: 90.377204, altitude: 18, heading: -1.745, kind: "rabindra-sarobar" },
  { label: "Baldha Garden", shortLabel: "BLG", lat: 23.716829, lon: 90.419405, altitude: 20, heading: 2.88, kind: "baldha-garden" },
  { label: "National Botanical Garden", shortLabel: "NBG", lat: 23.8211, lon: 90.3478, altitude: 24, heading: 0.1, kind: "botanical-garden" },
  // Between the two lakes, 116 m inside the main gate (OSM node 1813542591),
  // which faces east (80°) onto Zoo Road.
  { label: "Bangladesh National Zoo", shortLabel: "ZOO", lat: 23.8136, lon: 90.3469, altitude: 24, heading: 1.745, kind: "national-zoo", minimap: true },
  // OSM relation 7392256: a 97 × 95 m ring round a court; the entrance faces
  // Kazi Nazrul Islam Avenue to the east.
  { label: "Bangladesh National Museum", shortLabel: "BNM", lat: 23.7375, lon: 90.3945, altitude: 26, heading: Math.PI / 2, kind: "national-museum" },
  // OSM 478326295: the 63 × 19 m street-front bar, long axis 164°. Its entrance
  // face is taken to look ENE (74°) onto the road; not confirmed by an aerial.
  { label: "Liberation War Museum", shortLabel: "LWM", lat: 23.775565, lon: 90.36943, altitude: 26, heading: 1.85, kind: "liberation-museum", minimap: true },
  { label: "Bangladesh Military Museum", shortLabel: "BMM", lat: 23.763864, lon: 90.385289, altitude: 28, heading: 2.97, kind: "military-museum" },
  // The blue geodesic dome (OSM 737537259); the front faces Bijoy Sarani (355°).
  { label: "Novo Theatre", shortLabel: "NOV", lat: 23.763729, lon: 90.387275, altitude: 31, heading: -3.054, kind: "novo-theatre" },
  { label: "National Science Museum", shortLabel: "NSM", lat: 23.778928, lon: 90.3717, altitude: 24, heading: 0.26, kind: "science-museum" },
  { label: "Shishu Park", shortLabel: "SHP", lat: 23.736772, lon: 90.397785, altitude: 10, heading: 0, kind: "shishu-park" },
  // OSM way 32561560: the 86 × 62 m fairground (long axis 161°); the cartoon
  // gate faces WSW (251°) onto Mirpur Road.
  { label: "Shishu Mela", shortLabel: "SHM", lat: 23.773007, lon: 90.36788, altitude: 28, heading: -1.24, kind: "shishu-mela" },
  // OSM way 1036301057: the long NW–SE hospital spine (bearing 138°); the domed
  // entrance faces the NE forecourt (48°). The lat/lon is the dome.
  // OSM stadium way 121390579: an oval bowl 196 × 249 m, long axis 152°.
  { label: "Sher-e-Bangla National Cricket Stadium", shortLabel: "SBS", lat: 23.806854, lon: 90.363583, altitude: 50, heading: 0.489, kind: "sher-e-bangla-stadium", minimap: true },
  // Ziaur Rahman's mausoleum (OSM node 265576693); the front faces south (175°)
  // down the brick axis walk to the Crescent Lake bridge and the Parliament.
  { label: "Zia Udyan", shortLabel: "ZIA", lat: 23.766604, lon: 90.378172, altitude: 17, heading: 0.087, kind: "zia-udyan" },
  // OSM 1560283156 (Mughal, 15.7 × 22.6 m, long axis N–S); front faces east.
  { label: "Sat Gambuj Mosque", shortLabel: "SGM", lat: 23.757711, lon: 90.35897, altitude: 24, heading: 1.588, kind: "sat-gambuj-mosque" },
  // Compound OSM 435104024; the four Shiva temples face SSW (199°) across the
  // courtyard east of the pond.
  { label: "Dhakeshwari National Temple", shortLabel: "DKT", lat: 23.72305, lon: 90.39005, altitude: 14, heading: -0.332, kind: "dhakeshwari-temple" },
  // OSM node 2992690009, just south of the Arts Faculty; the figures face south.
  { label: "Aparajeyo Bangla", shortLabel: "APB", lat: 23.733799, lon: 90.392412, altitude: 12, heading: 0, kind: "aparajeyo-bangla" },
  { label: "Dhaka Medical College Hospital", shortLabel: "DMC", lat: 23.72562, lon: 90.39803, altitude: 28, heading: 2.304, kind: "dhaka-medical" },
  // OSM 245019710 (20 × 12 m, long axis N–S); the arcade faces east onto the
  // courtyard and its star-shaped pool.
  { label: "Star Mosque", shortLabel: "STM", lat: 23.715666, lon: 90.401559, altitude: 17, heading: Math.PI / 2, kind: "star-mosque" },
  // Centre of the 84 × 82 m umbrella-shell roof; the front faces the forecourt
  // to the west (268°) and the platforms run 440 m north.
  { label: "Kamalapur Railway Station", shortLabel: "KMR", lat: 23.73193, lon: 90.42611, altitude: 18, heading: -1.536, kind: "kamalapur-station", minimap: true },
  // OSM 24448507: the 150 × 128 m roof plate; the flagpole forecourt faces
  // east toward Begum Rokeya Sarani (inferred, 85°).
  { label: "Bangladesh-China Friendship Conference Centre", shortLabel: "BCF", lat: 23.769168, lon: 90.381376, altitude: 25, heading: 1.658, kind: "bcfcc" },
  // OSM 586535435 (229 × 212 m, seven floors); the main façade faces west
  // onto Pragati Sarani. Footprint mode.
  { label: "Jamuna Future Park", shortLabel: "JFP", lat: 23.813286, lon: 90.42379, altitude: 42, heading: -1.344, kind: "jamuna-future-park" },
  // OSM way 444229773, the 193 m deck of the white arch bridge across
  // Hatirjheel; local +Z runs down its axis to the SE (138°).
  { label: "Hatirjheel Bridge", shortLabel: "HJB", lat: 23.767836, lon: 90.412947, altitude: 23, heading: 0.733, kind: "hatirjheel-bridge" },
  // The ramps are the ten OSM ways named "Kuril Flyover", built in world axes.
  { label: "Kuril Flyover", shortLabel: "KFO", lat: 23.8231, lon: 90.4209, altitude: 16, heading: 0, kind: "kuril-flyover" },
  // OSM 345170898 (Azad Masjid, Road 36); the fin facade faces east over the Eidgah lawn.
  { label: "Gulshan Central Mosque", shortLabel: "GCM", lat: 23.790106, lon: 90.414579, altitude: 30, heading: 1.571, kind: "gulshan-central-mosque" },
  // OSM 24821768 (145 × 218 m, long axis N–S); the grandstand faces west (279°) to Airport Road.
  { label: "Bangladesh Army Stadium", shortLabel: "ARS", lat: 23.805601, lon: 90.404203, altitude: 40, heading: -1.728, kind: "army-stadium" },
  // TSC main block OSM 655714604 and the Raju sculpture (node 9150960977) on
  // the TSC Mor roundabout 60 m north. Footprint mode.
  { label: "TSC & Raju Memorial", shortLabel: "TSC", lat: 23.73225, lon: 90.3959, altitude: 16, heading: -2.985, kind: "tsc-raju" },
  // OSM 296816607, the magpie-robin pair in the roundabout basin; beaks to the NW.
  { label: "Doyel Chattar", shortLabel: "DOY", lat: 23.727996, lon: 90.400293, altitude: 9, heading: -2.356, kind: "doyel-chattar" },
  // Centre of the Motijheel roundabout (OSM ways 15491646 and 1099855656).
  { label: "Shapla Chattar", shortLabel: "SHP", lat: 23.726557, lon: 90.421619, altitude: 13, heading: 0, kind: "shapla-chattar" },
  // OSM 296802766, the 60 × 33 m plinth (long axis 167°) under three hypar
  // shells; the main stair faces WSW (257°) toward the Shahbag road.
  { label: "Mausoleum of Three Leaders", shortLabel: "TNM", lat: 23.729107, lon: 90.399921, altitude: 14, heading: -1.344, kind: "three-leaders-mausoleum" },
  // OSM 234106448 (32 × 22 m) on the north bank of its tank (OSM 234069504);
  // the columned loggia and the two blue domes face south over the water.
  { label: "Hussaini Dalan", shortLabel: "HSD", lat: 23.7223, lon: 90.39798, altitude: 19, heading: 0.017, kind: "hussaini-dalan" },
  // OSM ferry terminal 332507445: the quay and pontoons follow the in-game
  // Buriganga bank (bearing 121°), and the launches moor bow-in from the
  // river (front faces 211°).
  { label: "Sadarghat Launch Terminal", shortLabel: "SLT", lat: 23.7058, lon: 90.4092, altitude: 15, heading: -0.541, kind: "sadarghat-terminal" },
  // OSM relation 15508050: a white courtyard block (long axis 171°) whose
  // domed entrance tower faces east (81°) over the lotus fountain.
  { label: "Supreme Court of Bangladesh", shortLabel: "SPC", lat: 23.731056, lon: 90.402907, altitude: 36, heading: 1.728, kind: "supreme-court" },
  // OSM 24477071: a near-round 229 × 220 m bowl round a N–S pitch; the
  // covered stand is on the ESE arc.
  { label: "National Stadium", shortLabel: "NST", lat: 23.727981, lon: 90.413532, altitude: 24, heading: 0, kind: "national-stadium" },
  // OSM 1074764129: the curved brick wall hugs the west edge of the D-shaped
  // pool (OSM 320577211, drawn from map data); its concave face looks ENE (77°).
  { label: "Rayer Bazar Martyred Intellectuals Memorial", shortLabel: "RBM", lat: 23.75082, lon: 90.35725, altitude: 18, heading: 1.798, kind: "rayer-bazar-memorial" },
  // OSM way 462486324: a 688 × 170 m lawn strip of parked aircraft (long axis
  // 165°); the gate faces WSW (255°) onto Begum Rokeya Sarani. The lat/lon is
  // the site centroid, on the pond; the An-24 is 75 m NNW of it.
  { label: "Bangladesh Air Force Museum", shortLabel: "AFM", lat: 23.778157, lon: 90.381077, altitude: 10, heading: -1.309, kind: "air-force-museum" },
  // OSM way 32562242: the room slab runs ENE (70°) along the south side of a
  // podium wedge; the porte-cochère faces NNW (340°, inferred).
  { label: "Sonargaon Hotel", shortLabel: "PPS", lat: 23.749564, lon: 90.394453, altitude: 34, heading: -2.793, kind: "sonargaon-hotel" },
  // OSM 571232877 (the old Sangsad Bhaban, Tejgaon); the portico faces west
  // over the formal lawns (inferred).
  { label: "Prime Minister's Office", shortLabel: "PMO", lat: 23.76835, lon: 90.39184, altitude: 12, heading: -1.571, kind: "pm-office" },
  // OSM 243376194 (31 × 16 m, long axis 98°); the bell tower stands over the
  // west door (278°), the apse at the east end.
  { label: "Armenian Church", shortLabel: "ARM", lat: 23.712456, lon: 90.402228, altitude: 22, heading: -1.71, kind: "armenian-church" },
  // OSM 948448576, the 1857 memorial in the north half of the oval park (way 34339923).
  { label: "Bahadur Shah Park", shortLabel: "BSP", lat: 23.709417, lon: 90.412344, altitude: 18, heading: 0, kind: "bahadur-shah-park" },
  // OSM 439770540 (26 × 15 m, long axis 174°) in its walled garden (way
  // 439770049); the belvedere front faces west (264°) across the lawn to the pond.
  { label: "Rose Garden Palace", shortLabel: "RGP", lat: 23.718358, lon: 90.4264, altitude: 22, heading: -1.466, kind: "rose-garden-palace" },
  // The old airport, now BAF Base Bashar (OSM aerodrome 622567201). The row
  // sits on the midpoint of runway 17/35 and its heading turns local +Z down
  // the runway (bearing 164.4°); see TEJGAON_AIRPORT in ground-infrastructure.ts.
  { label: "Tejgaon Airport", shortLabel: "TEJ", lat: TEJGAON_AIRPORT.centre[0], lon: TEJGAON_AIRPORT.centre[1], altitude: 14, heading: TEJGAON_AIRPORT.heading, kind: "tejgaon-airport" },
  // The intercity bus terminals, built in world axes on their OSM yards.
  { label: "Sayedabad Bus Terminal", shortLabel: "SBT", lat: SAYEDABAD_BUS_TERMINAL.centre[0], lon: SAYEDABAD_BUS_TERMINAL.centre[1], altitude: 8, heading: 0, kind: "sayedabad-bus-terminal" },
  { label: "Gabtoli Bus Terminal", shortLabel: "GBT", lat: GABTOLI_BUS_TERMINAL.centre[0], lon: GABTOLI_BUS_TERMINAL.centre[1], altitude: 8, heading: 0, kind: "gabtoli-bus-terminal" },
];
// Landmarks that live in their own files (app/landmarks/<kind>.ts) join the
// table here. Everything a built-in kind keeps in a per-kind table or branch
// (clearing radius, extents, heading, colliders, names, parks, inspection
// distance) a module carries itself, looked up through this map.
export const LANDMARK_MODULE_BY_KIND = new Map<DhakaLandmark["kind"], LandmarkModule>();
{
  const builtInKinds = new Set<string>(DHAKA_LANDMARKS.map((landmark) => landmark.kind));
  for (const landmarkModule of LANDMARK_MODULES) {
    if (builtInKinds.has(landmarkModule.key)) {
      console.error(`Landmark module "${landmarkModule.key}" duplicates a built-in landmark kind. Skipped.`);
      continue;
    }
    LANDMARK_MODULE_BY_KIND.set(landmarkModule.key, landmarkModule);
    DHAKA_LANDMARKS.push({
      label: landmarkModule.label,
      shortLabel: landmarkModule.shortLabel,
      lat: landmarkModule.lat,
      lon: landmarkModule.lon,
      altitude: landmarkModule.altitude,
      heading: landmarkModule.heading,
      kind: landmarkModule.key,
      minimap: landmarkModule.minimap,
    });
  }
  registerPlaceNames(Object.fromEntries([...LANDMARK_MODULE_BY_KIND.values()].map((landmarkModule) => [landmarkModule.label, landmarkModule.labelBn])));
}

// Launch sites offered on the title screen. Picking one moves the attract-mode
// bird immediately, so the choice previews itself behind the panel.
export const LAUNCH_SITES = [
  { id: "sangsad", short: "JSB", label: "Sangsad Bhaban", lat: 23.7622884, lon: 90.3785482, alt: 175 },
  { id: "old-dhaka", short: "AHM", label: "Old Dhaka", lat: 23.7084768, lon: 90.4055988, alt: 150 },
  { id: "hatirjheel", short: "HJL", label: "Hatirjheel", lat: 23.771125, lon: 90.4133385, alt: 140 },
  { id: "airport", short: "DAC", label: "Shahjalal Airport", lat: 23.84343, lon: 90.39784, alt: 195 },
] as const;

export const MRT_LINE_6_STATIONS = [
  { label: "Uttara North", lat: 23.87125, lon: 90.39818 },
  { label: "Pallabi", lat: 23.82556, lon: 90.36681 },
  { label: "Mirpur 10", lat: 23.80674, lon: 90.36863 },
  { label: "Agargaon", lat: 23.77824, lon: 90.38018 },
  { label: "Bijoy Sarani", lat: 23.76486, lon: 90.38508 },
  { label: "Farmgate", lat: 23.75875, lon: 90.38776 },
  { label: "Karwan Bazar", lat: 23.75135, lon: 90.39364 },
  { label: "Shahbagh", lat: 23.73838, lon: 90.39594 },
  { label: "Dhaka University", lat: 23.7324, lon: 90.39811 },
  { label: "Secretariat", lat: 23.73124, lon: 90.40873 },
  { label: "Motijheel", lat: 23.72743, lon: 90.42048 },
];
