// Latitude, longitude and cruise height in metres. The pilot joins the loop
// ahead of the current heading so a route change never teleports the bird.
export const journeys = {
  city: [
    [23.77051, 90.41635, 118], // Hatirjheel
    [23.79308, 90.41693, 128], // Gulshan Lake
    [23.76229, 90.37855, 116], // Parliament
    [23.74608, 90.37506, 110], // Dhanmondi Lake
    [23.71884, 90.38815, 108], // Lalbagh
    [23.70848, 90.40560, 114], // Ahsan Manzil
    [23.72733, 90.40193, 112], // Curzon Hall
    [23.73569, 90.40135, 115], // Ramna
  ],
  lakes: [
    [23.76046, 90.40860, 78], // western inlet
    [23.76277, 90.41028, 65],
    [23.76687, 90.41189, 72],
    [23.77005, 90.41532, 88],
    [23.76960, 90.42043, 90],
    [23.77538, 90.42280, 125], // Gulshan approach
    [23.77944, 90.41789, 114],
    [23.77328, 90.41179, 132], // return over Tejgaon
    [23.76522, 90.40493, 121],
  ],
  old: [
    [23.71884, 90.38815, 115], // Lalbagh
    [23.71035, 90.39716, 90], // Buriganga
    [23.70727, 90.40432, 76],
    [23.70501, 90.40806, 68], // Sadarghat
    [23.70257, 90.41184, 84],
    [23.70916, 90.41368, 118],
    [23.71404, 90.40583, 132], // Old Dhaka rooftops
    [23.71906, 90.39854, 109],
  ],
} as const;

export type Journey = keyof typeof journeys;
export const journeyIds = Object.keys(journeys) as Journey[];
