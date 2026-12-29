// Initialisation idempotente du replica set mono-nœud de Docker Compose.
// Ne jamais reconfigurer un replica set déjà initialisé.
const admin = db.getSiblingDB('admin');
admin.auth(process.env.MONGO_INITDB_ROOT_USERNAME, process.env.MONGO_INITDB_ROOT_PASSWORD);
const hello = admin.runCommand({ hello: 1 });
if (hello.setName === 'rs0' && hello.isWritablePrimary) quit(0);
if (hello.isreplicaset && !hello.setName) {
  // replSetInitiate est refusé si une configuration existe déjà.
  admin.runCommand({
    replSetInitiate: { _id: 'rs0', members: [{ _id: 0, host: 'mongodb:27017' }] },
  });
}
quit(1);
