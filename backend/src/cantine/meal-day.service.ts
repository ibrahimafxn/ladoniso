import {
  BadRequestException,
  ConflictException,
  Injectable,
  Module,
} from '@nestjs/common';
import {
  InjectModel,
  MongooseModule,
  Prop,
  Schema,
  SchemaFactory,
} from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { IsBoolean, IsDateString, Matches } from 'class-validator';

export class ChangeDayDto {
  @IsDateString({ strict: true })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  date: string;

  @IsBoolean()
  closed: boolean;
}

@Schema({ collection: 'cantine_journees', versionKey: false })
export class MealDay {
  @Prop({ type: String }) _id: string;
  @Prop({ default: false }) closed: boolean;
  @Prop({ type: [String], default: [] }) writers: string[];
  @Prop({
    type: [{ _id: false, at: Date, actor: String, closed: Boolean }],
    default: [],
  })
  events: { at: Date; actor: string; closed: boolean }[];
}

export const MealDaySchema = SchemaFactory.createForClass(MealDay);

@Injectable()
export class MealDayService {
  constructor(
    @InjectModel(MealDay.name) private readonly days: Model<MealDay>,
  ) {}

  private key(school: string, date: string) {
    if (
      !Types.ObjectId.isValid(school) ||
      typeof date !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      !Number.isFinite(Date.parse(date)) ||
      new Date(date).toISOString().slice(0, 10) !== date
    )
      throw new BadRequestException('École ou date invalide');
    return school.toLowerCase() + ':' + date;
  }

  private async ensure(_id: string) {
    await this.days.updateOne(
      { _id },
      { $setOnInsert: { closed: false, writers: [], events: [] } },
      { upsert: true },
    );
  }

  async status(school: string, date: string) {
    const day = await this.days
      .findById(this.key(school, date))
      .select('closed')
      .lean();
    return { closed: day?.closed ?? false };
  }

  async events(school: string, date: string) {
    const day = await this.days
      .findById(this.key(school, date))
      .select('events')
      .lean();
    return day?.events ?? [];
  }

  async change(school: string, { date, closed }: ChangeDayDto, actor: string) {
    const _id = this.key(school, date);
    await this.ensure(_id);
    const result = await this.days.updateOne(
      { _id, closed: !closed, writers: { $size: 0 } },
      {
        $set: { closed },
        $push: { events: { at: new Date(), actor, closed } },
      },
    );
    if (!result.matchedCount)
      throw new ConflictException(
        'État modifié ou saisie en cours. Actualisez la journée.',
      );
    return { closed };
  }

  // La clôture et les réservations se disputent le même document, même
  // avec plusieurs instances Nest et un MongoDB local sans replica set.
  async write<T>(
    school: string,
    date: string,
    resource: string,
    work: () => Promise<T>,
  ): Promise<T> {
    const _id = this.key(school, date);
    await this.ensure(_id);
    const result = await this.days.updateOne(
      { _id, closed: false, writers: { $ne: resource } },
      { $push: { writers: resource } },
    );
    if (!result.matchedCount)
      throw new ConflictException('Journée clôturée ou saisie en cours.');
    try {
      return await work();
    } finally {
      await this.days.updateOne({ _id }, { $pull: { writers: resource } });
    }
  }
}

@Module({
  imports: [
    MongooseModule.forFeature([{ name: MealDay.name, schema: MealDaySchema }]),
  ],
  providers: [MealDayService],
  exports: [MealDayService],
})
export class MealDayModule {}
