import source from '../../../../../assets/data/shalom_agencies.json';

export interface Agency {
  id: string;
  name: string;
  department: string;
  province: string;
  district: string;
  address: string;
  latitude: number | null;
  longitude: number | null;
}

export const shalomAgencies: readonly Agency[] = source.agencies
  .filter(({ web, canReceive, id }) => web && canReceive && id)
  .map(
    ({
      id,
      locationName,
      name,
      department,
      province,
      district,
      address,
      latitude,
      longitude,
    }) => ({
      id,
      name: locationName || name,
      department,
      province,
      district,
      address,
      latitude,
      longitude,
    }),
  );

export const agenciesById = new Map(
  shalomAgencies.map((agency) => [agency.id, agency]),
);
