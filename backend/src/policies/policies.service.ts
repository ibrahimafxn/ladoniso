import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { createHash } from 'node:crypto';
import { Model, Types } from 'mongoose';
import {
  PolicyDocument,
  PolicyDocumentDocument,
  PolicyType,
} from './policy-document.schema';
import {
  PolicyAcceptance,
  PolicyAcceptanceDocument,
} from './policy-acceptance.schema';

export interface PolicyUserContext {
  userId: string;
  ecoleId?: string | null;
  roles: string[];
}

export interface AcceptPoliciesContext extends PolicyUserContext {
  policyIds: string[];
  ipAddress?: string | null;
  userAgent?: string | null;
  locale?: string;
  source?: string;
}

const DEFAULT_VERSION = '2026-07';

type DefaultPolicy = Pick<
  PolicyDocument,
  | 'type'
  | 'version'
  | 'title'
  | 'summary'
  | 'contentMarkdown'
  | 'applicableRoles'
  | 'required'
>;

const DEFAULT_POLICIES: DefaultPolicy[] = [
  {
    type: PolicyType.PRIVACY,
    version: DEFAULT_VERSION,
    title: 'Politique de confidentialité Doniso',
    summary:
      'Explique quelles données sont collectées, pourquoi elles sont utilisées et comment elles sont protégées.',
    applicableRoles: [],
    required: true,
    contentMarkdown: [
      'Doniso traite les données scolaires, familiales et administratives nécessaires au suivi éducatif.',
      'Les données sont utilisées pour authentifier les utilisateurs, gérer la scolarité, communiquer avec les familles et produire les indicateurs autorisés.',
      'Les données sensibles, notamment santé/PAI, sont protégées par des contrôles d’accès et des mécanismes de chiffrement lorsque requis.',
      'Chaque utilisateur dispose de droits d’accès, de rectification, d’opposition et de demande d’effacement selon les obligations légales applicables.',
    ].join('\n\n'),
  },
  {
    type: PolicyType.SECURITY,
    version: DEFAULT_VERSION,
    title: 'Politique de sécurité et d’usage',
    summary:
      'Présente les règles de sécurité à respecter pour protéger les comptes, les élèves et les données de l’établissement.',
    applicableRoles: [],
    required: true,
    contentMarkdown: [
      'Chaque compte est personnel. Les identifiants ne doivent pas être partagés.',
      'Les accès sont journalisés pour protéger les élèves, détecter les abus et répondre aux exigences d’audit.',
      'Les utilisateurs doivent signaler toute suspicion de compromission, perte de téléphone ou accès non autorisé.',
      'Toute consultation ou export de données doit correspondre à une mission légitime dans le périmètre autorisé.',
    ].join('\n\n'),
  },
  {
    type: PolicyType.RIGHTS,
    version: DEFAULT_VERSION,
    title: 'Droits des personnes et conformité ARTCI/RGPD',
    summary:
      'Rappelle les droits des utilisateurs sur leurs données et les canaux de demande disponibles dans Doniso.',
    applicableRoles: [],
    required: true,
    contentMarkdown: [
      'Vous pouvez demander l’accès, la rectification, la portabilité, l’opposition ou l’effacement de certaines données.',
      'Les demandes sont traitées selon les délais légaux et les contraintes de conservation scolaire ou administrative.',
      'Les parents disposent d’un espace “Mes droits” pour suivre les demandes liées à leur compte et à leurs enfants.',
      'Les traitements sensibles sont documentés et auditables par les responsables habilités.',
    ].join('\n\n'),
  },
];

@Injectable()
export class PoliciesService {
  constructor(
    @InjectModel(PolicyDocument.name)
    private readonly policyModel: Model<PolicyDocumentDocument>,
    @InjectModel(PolicyAcceptance.name)
    private readonly acceptanceModel: Model<PolicyAcceptanceDocument>,
  ) {}

  async getRequiredForUser(context: PolicyUserContext) {
    await this.ensureDefaultPolicies();

    const policies = await this.policyModel
      .find({
        active: true,
        required: true,
        $or: [
          { applicableRoles: { $size: 0 } },
          { applicableRoles: { $in: context.roles } },
        ],
      })
      .sort({ type: 1, effectiveAt: 1 })
      .lean()
      .exec();

    const accepted = await this.acceptanceModel
      .find({
        userId: new Types.ObjectId(context.userId),
        policyId: { $in: policies.map((policy) => policy._id) },
      })
      .select('policyId version checksum acceptedAt')
      .lean()
      .exec();

    const acceptedKeys = new Set(
      accepted.map(
        (row) => `${row.policyId.toString()}:${row.version}:${row.checksum}`,
      ),
    );
    const required = policies.map((policy) => ({
      id: policy._id.toString(),
      type: policy.type,
      version: policy.version,
      title: policy.title,
      summary: policy.summary,
      contentMarkdown: policy.contentMarkdown,
      required: policy.required,
      checksum: policy.checksum,
      effectiveAt: policy.effectiveAt,
      accepted: acceptedKeys.has(
        `${policy._id.toString()}:${policy.version}:${policy.checksum}`,
      ),
    }));

    return {
      allAccepted: required.every((policy) => policy.accepted),
      required,
    };
  }

  async acceptRequired(context: AcceptPoliciesContext) {
    const { required } = await this.getRequiredForUser(context);
    const requiredIds = new Set(required.map((policy) => policy.id));
    const acceptedIds = new Set(context.policyIds);
    const missing = [...requiredIds].filter((id) => !acceptedIds.has(id));

    if (missing.length > 0) {
      return { accepted: false, missing };
    }

    const now = new Date();
    const ecoleObjectId = context.ecoleId
      ? new Types.ObjectId(context.ecoleId)
      : null;

    await this.acceptanceModel.bulkWrite(
      required.map((policy) => ({
        updateOne: {
          filter: {
            userId: new Types.ObjectId(context.userId),
            policyId: new Types.ObjectId(policy.id),
            version: policy.version,
          },
          update: {
            $setOnInsert: {
              userId: new Types.ObjectId(context.userId),
              ecoleId: ecoleObjectId,
              policyId: new Types.ObjectId(policy.id),
              policyType: policy.type,
              version: policy.version,
              acceptedAt: now,
              rolesAtAcceptance: context.roles,
              ipAddress: context.ipAddress ?? null,
              userAgent: context.userAgent ?? null,
              checksum: policy.checksum,
              locale: context.locale ?? 'fr',
              source: context.source ?? 'web',
            },
          },
          upsert: true,
        },
      })),
    );

    return { accepted: true, missing: [] };
  }

  private async ensureDefaultPolicies(): Promise<void> {
    await Promise.all(
      DEFAULT_POLICIES.map((policy) => {
        const checksum = this.checksum(policy.contentMarkdown);
        return this.policyModel
          .updateOne(
            { type: policy.type, version: policy.version },
            {
              $setOnInsert: {
                ...policy,
                checksum,
                active: true,
                effectiveAt: new Date('2026-07-10T00:00:00.000Z'),
                createdBy: 'system',
              },
            },
            { upsert: true },
          )
          .exec();
      }),
    );
  }

  private checksum(content: string): string {
    return createHash('sha256').update(content, 'utf8').digest('hex');
  }
}
