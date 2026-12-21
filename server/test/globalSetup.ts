import { MongoBinary } from 'mongodb-memory-server';

/**
 * Runs once before the parallel test workers start. Downloading the mongod binary here
 * avoids several workers racing on the same download (and lock file) on a fresh machine.
 */
export default async function globalSetup(): Promise<void> {
  await MongoBinary.getPath();
}
