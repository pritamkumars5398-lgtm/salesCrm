import { User, IUser } from "@/infrastructure/db/models/User";
import { DuplicateEmailError, type UserRecord, type UserRepository } from "../domain/auth.ports";

function toRecord(u: Pick<IUser, "name" | "email" | "passwordHash" | "sessionVersion"> & { _id: unknown }): UserRecord {
  return { id: String(u._id), name: u.name, email: u.email, passwordHash: u.passwordHash, sessionVersion: u.sessionVersion ?? 0 };
}

export class MongoUserRepository implements UserRepository {
  async findByEmail(email: string) {
    const u = await User.findOne({ email }).lean();
    return u ? toRecord(u) : null;
  }

  async findById(id: string) {
    const u = await User.findById(id).lean();
    return u ? toRecord(u) : null;
  }

  async create(input: { name: string; email: string; passwordHash: string }) {
    try {
      return toRecord(await User.create(input));
    } catch (err) {
      if ((err as { code?: number }).code === 11000) throw new DuplicateEmailError(input.email);
      throw err;
    }
  }

  async updatePasswordHash(id: string, passwordHash: string) {
    await User.updateOne({ _id: id }, { $set: { passwordHash } });
  }

  async changePassword(id: string, passwordHash: string) {
    const u = await User.findByIdAndUpdate(
      id,
      { $set: { passwordHash }, $inc: { sessionVersion: 1 } },
      { new: true, projection: "sessionVersion" },
    ).lean();
    return u?.sessionVersion ?? 0;
  }

  async updateName(id: string, name: string) {
    await User.updateOne({ _id: id }, { $set: { name } });
  }
}
