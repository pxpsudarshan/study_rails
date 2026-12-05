module SidebarHelper
  def show_app_sidebar?
    (current_user.present? || current_comp.present?) && controller_name != 'mains' && action_name != 'new_user'
  end

  def sidebar_groups
    if current_comp.present?
      groups = [[t('sidebar.recruitment'), [
        ['sidebar.dashboard', kaisha_menus_path, 'home'], ['navbar.offer', kaisha_offers_path, 'search'],
        ['navbar.job_profile', kaisha_job_profiles_path, 'briefcase'], ['navbar.company_store', new_kaisha_company_store_path, 'book']
      ]]]
      management = [['navbar.user', kaisha_users_path, 'users'], ['navbar.progress', kaisha_progress_index_path, 'chart-line']]
      management.unshift(['navbar.comp', kaisha_comps_path, 'building']) if current_comp.access_type != Comp::ACCESS_TYPE::OTHER
      groups << [strip_tags(t('navbar.master')), management]
    else
      groups = [[nil, [
        ['sidebar.dashboard', menus_path, 'home'], ['feature.vocab_hiragana', gois_path, 'book'],
        ['feature.vocab_native', foreigns_path, 'language'], ['feature.kanji', kanjis_path, 'font'],
        ['feature.parts', parts_path, 'puzzle-piece'], ['feature.mycard', vocab_mycards_path, 'clone'],
        ['feature.quiz', quizes_path, 'question-circle'],
        ['feature.conversation', specified_conversations_path, 'comments'],
        ['video_learning.title', video_lessons_path, 'play-circle']
      ]], [t('sidebar.track'), [['sidebar.progress', charts_path, 'chart-line']]],
        [t('sidebar.career'), [['navbar.job', jobs_path, 'briefcase'], ['navbar.store', new_store_path, 'book-open'], ['navbar.profile', profile_user_path(current_user), 'user']]]]
      if current_user.access_type != User::ACCESS_TYPE::USER
        management = [['video_learning.manage', admin_video_genres_path, 'play-circle'], ['navbar.vocab_table', admin_vocab_tables_path, 'book'], ['navbar.audio_a', admin_audio_as_path, 'comments'], ['navbar.tokutei', admin_tokuteis_path, 'tasks']]
        if current_user.access_type == User::ACCESS_TYPE::KANRISHA
          management.unshift(['navbar.vocab_genre', admin_vocab_genres_path, 'tags'])
          unless current_user.comp&.channel_id.present?
            management.unshift(['navbar.channel', admin_channels_path, 'broadcast-tower'], ['navbar.block_ip', admin_block_ips_path, 'ban'], ['navbar.parts_table', admin_parts_tables_path, 'puzzle-piece'], ['navbar.kanji_table', admin_kanji_tables_path, 'font'])
          end
        end
        groups << [strip_tags(t('navbar.master')), management]
      end
    end
    groups
  end

  def sidebar_link(label, path, icon, method: :get, **html_options)
    # Match nested actions as well as the collection page, without matching sibling controllers.
    base = path.sub(%r{/new\z}, '')
    active = request.path == path || request.path == base || request.path.start_with?("#{base}/")
    active ||= request.path == root_path && path == menus_path
    label = strip_tags(t(label)).strip
    active = false unless method == :get
    content = content_tag(:i, '', class: "fas fa-#{icon} fa-fw", aria: { hidden: true }) + content_tag(:span, label)
    options = { class: "nav-link d-flex align-items-center rounded-0 mb-1#{' active' if active}", title: label, aria: { label: label, current: ('page' if active) } }
    options[:method] = method unless method == :get
    link_to content, path, options.merge(html_options)
  end
end
