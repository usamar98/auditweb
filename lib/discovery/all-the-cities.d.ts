declare module "all-the-cities" {
  const cities: Array<{
    name: string;
    adminCode: string;
    country: string;
    population: number;
    loc: { coordinates: [number, number] };
  }>;
  export default cities;
}
