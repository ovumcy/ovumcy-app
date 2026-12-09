### Security

- **Deleted health data is overwritten on the device.** The local database now writes zeros over
  the space a deleted entry occupied, including everything a sync restore replaces. Before, the
  old encrypted copy stayed in the database file until new data happened to reuse that space.
