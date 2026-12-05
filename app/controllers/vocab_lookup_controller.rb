class VocabLookupController < ApplicationController
  WORD = /\A[\p{Han}\p{Hiragana}\p{Katakana}ー々・～〜（）()0-9０-９A-Za-zＡ-Ｚａ-ｚ]{1,64}\z/
  SURU_SUFFIXES = %w[（する） (する)].freeze
  TILDE_PREFIXES = %w[～ 〜].freeze

  def index
    word = params[:q].strip if params[:q].is_a?(String)
    return render json: [] unless word && WORD.match?(word)

    entries = VocabTable.comp_vocab_tables(current_user.comp&.channel_id)
      .where(hide_flg: false, vocab_code: dictionary_forms(word))
      .order(:sort, :id).limit(20).pluck(:id, :vocab_code, :vocab_read)
    return render json: [] if entries.empty?

    languages = [current_user.lang_id, "EN"].compact.uniq
    meanings = VocabNation.where(vocab_table_id: entries.map(&:first), hide_flg: false, lang: languages)
      .order(:id).pluck(:vocab_table_id, :lang, :nation_code).group_by(&:first)

    render json: entries.map { |id, code, reading|
      meaning = meanings.fetch(id, []).sort_by { |_, lang, _| languages.index(lang) }
        .filter_map { |_, _, translation| translation.presence }.first
      { word: code, reading: reading, meaning: meaning, url: jlpt_path(id) }
    }
  end

  private

  def dictionary_forms(word)
    base = word.delete_prefix("～").delete_prefix("〜").delete_suffix("（する）").delete_suffix("(する)")
    return [word] if base.empty?

    ["", *TILDE_PREFIXES].product(["", *SURU_SUFFIXES]).map { |prefix, suffix| prefix + base + suffix } | [word]
  end
end
